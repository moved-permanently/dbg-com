/**
 * Lighthouse in CI (order 99), the pure part: the pages, the thresholds, the one named exception,
 * the median of 3 runs per category, the verdict and the job summary table. The runner
 * (tools/lighthouse/ci.mjs) runs the pinned Lighthouse CLI; the workflow is
 * .github/workflows/lighthouse.yaml. Unit tests: test/lighthouse-ci.test.mjs.
 */

/** the Lighthouse version of the runs (the one PageSpeed Insights used on 1 Dec 2026) */
export const LIGHTHOUSE_VERSION = '13.6.0';

const GROUP = 'https://main--dbg-com--moved-permanently.aem.live';
const EUREX = 'https://main--dbg-eurex--moved-permanently.aem.live';

/** 4 group, 4 English and (order 151) 4 German Eurex pages on aem.live (published), mobile */
export const PAGES = [
  { site: 'dbg-com', name: 'Group home (DE)', url: `${GROUP}/dbg-de` },
  { site: 'dbg-com', name: 'Investor Relations', url: `${GROUP}/dbg-de/investor-relations` },
  { site: 'dbg-com', name: 'Press release', url: `${GROUP}/dbg-en/media/news-stories/press-releases/deutsche-b-rse-group-receives-unconditional-clearance-of-allfunds-acquisition-from-european-commission-5789320` },
  { site: 'dbg-com', name: 'Instrument search', url: `${GROUP}/dbg-de/produktsuche` },
  { site: 'dbg-eurex', name: 'Eurex home', url: `${EUREX}/` },
  { site: 'dbg-eurex', name: 'DAX Futures (live prices)', url: `${EUREX}/ex-en/markets/idx/dax/dax-futures-139902` },
  { site: 'dbg-eurex', name: 'Eurex news', url: `${EUREX}/ex-en/find/news-center/news` },
  { site: 'dbg-eurex', name: 'About Eurex', url: `${EUREX}/ex-en/find/about-us` },
  { site: 'dbg-eurex', name: 'Eurex home (DE)', url: `${EUREX}/ex-de` },
  { site: 'dbg-eurex', name: 'DAX-Futures (DE, live prices)', url: `${EUREX}/ex-de/maerkte/idx/dax/dax-futures-141170` },
  { site: 'dbg-eurex', name: 'Rundschreiben (DE)', url: `${EUREX}/ex-de/ressourcen/rundschreiben` },
  { site: 'dbg-eurex', name: 'Börsenmitglieder (DE, list)', url: `${EUREX}/ex-de/handel/teilnehmerlisten/boersenmitglieder` },
];

/** the job fails only under these (0..100); SEO is shown but not judged (the showcase is noindex) */
export const THRESHOLDS = { performance: 85, accessibility: 95, 'best-practices': 90 };
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];

/**
 * The one named exception, instead of a lower bar for every page: on Investor Relations the
 * deprecations audit is left out of best practices when everything it reports is EQS's unload
 * listener (charts3.equitystory.com, the share-price frame); any other deprecation counts.
 * The fix is on EQS's side (pagehide instead of unload); see docs/demo-day.md.
 */
export const EXCEPTIONS = [{
  path: '/dbg-de/investor-relations',
  category: 'best-practices',
  audit: 'deprecations',
  source: /charts3\.equitystory\.com/,
  text: /unload/i,
  reason: 'deprecations: EQS unload listener (charts3.equitystory.com, the share-price frame)',
}];

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const pathOf = (url) => {
  try {
    return new URL(url).pathname.replace(/\/+$/, '') || '/';
  } catch (e) {
    return '';
  }
};

/** a category's score (0..1) from its audits, without the audit `skip` */
function scoreWithout(lhr, category, skip) {
  const refs = (lhr.categories[category]?.auditRefs || [])
    .filter((r) => r.id !== skip && r.weight > 0)
    .filter((r) => typeof lhr.audits[r.id]?.score === 'number');
  const weight = refs.reduce((s, r) => s + r.weight, 0);
  return weight ? refs.reduce((s, r) => s + r.weight * lhr.audits[r.id].score, 0) / weight : null;
}

/** whether an exception applies to this result: its page, and its audit reports only what it names */
function applies(exception, lhr) {
  if (pathOf(lhr.requestedUrl || lhr.finalDisplayedUrl) !== exception.path) return false;
  const audit = lhr.audits?.[exception.audit];
  if (!audit || audit.score === null || audit.score >= 1) return false;
  const items = audit.details?.items || [];
  return items.length > 0 && items.every((item) => {
    const text = JSON.stringify(item);
    return exception.source.test(text) && exception.text.test(text);
  });
}

/** one run's scores (0..100) and the exceptions it needed */
export function scoresOf(lhr, exceptions = EXCEPTIONS) {
  const scores = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round((lhr.categories[c]?.score ?? 0) * 100)]));
  const excused = [];
  exceptions.filter((e) => applies(e, lhr)).forEach((e) => {
    const without = scoreWithout(lhr, e.category, e.audit);
    if (without === null) return;
    scores[e.category] = Math.round(without * 100);
    excused.push(e.reason);
  });
  return { ...scores, excused };
}

/** the median per category over the runs of one page */
export function medianScores(runs) {
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round(median(runs.map((r) => r[c])))]));
  return { ...out, excused: [...new Set(runs.flatMap((r) => r.excused))], runs: runs.length };
}

/** what fails: "name: category score < threshold", or the page's error */
export function verdict(rows, thresholds = THRESHOLDS) {
  return rows.flatMap((row) => {
    if (row.error) return [`${row.name}: ${row.error}`];
    return Object.entries(thresholds)
      .filter(([c, min]) => row.scores[c] < min)
      .map(([c, min]) => `${row.name}: ${c} ${row.scores[c]} < ${min}`);
  });
}

/** the job summary: one row per page, ❌ under a threshold, * where an exception applied */
export function summaryTable(rows, thresholds = THRESHOLDS) {
  const cell = (row, c) => {
    const v = row.scores[c];
    const mark = thresholds[c] !== undefined && v < thresholds[c] ? ' ❌' : '';
    const star = c === 'best-practices' && row.scores.excused?.length ? '*' : '';
    return `${v}${star}${mark}`;
  };
  const lines = [
    '| Page | Performance | Accessibility | Best practices | SEO | Note |',
    '|---|---|---|---|---|---|',
    ...rows.map((row) => (row.error
      ? `| [${row.name}](${row.url}) | – | – | – | – | ${row.error} |`
      : `| [${row.name}](${row.url}) | ${CATEGORIES.map((c) => cell(row, c)).join(' | ')} | ${row.scores.runs ? `median of ${row.scores.runs}` : ''} |`)),
  ];
  const notes = rows.filter((r) => r.scores?.excused?.length)
    .flatMap((r) => r.scores.excused.map((e) => `\\* excused: ${e} (${r.name})`));
  const limits = `Fails under: performance ${thresholds.performance}, accessibility ${thresholds.accessibility}, best practices ${thresholds['best-practices']} (mobile, Lighthouse ${LIGHTHOUSE_VERSION}). SEO is shown only: the showcase is noindex on purpose.`;
  return [...lines, '', ...notes.map((n) => `${n}  `), limits].join('\n');
}
