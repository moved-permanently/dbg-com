/**
 * The accessibility gate (order 102), the pure part: the pages, the pinned versions, the named
 * exceptions for third-party frames, the classification of axe-core results, the verdict and the
 * job summary table. The runner is tools/a11y/axe.mjs (job "axe" in
 * .github/workflows/lighthouse.yaml). Unit tests: test/a11y-axe.test.mjs.
 */
import { PAGES as LIGHTHOUSE_PAGES } from '../lighthouse/scores.mjs';

export const AXE_VERSION = '4.14.1';
export const PUPPETEER_VERSION = '25.19.0';

const GROUP = 'https://main--dbg-com--moved-permanently.aem.live';
const EUREX = 'https://main--dbg-eurex--moved-permanently.aem.live';

/** the 12 Lighthouse pages (with the 4 German Eurex pages since order 151) and four more */
export const PAGES = [
  ...LIGHTHOUSE_PAGES,
  { site: 'dbg-com', name: 'IR list (ad-hoc announcements)', url: `${GROUP}/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen` },
  { site: 'dbg-com', name: 'GraphQL demo', url: `${GROUP}/dbg-de/demo/graphql` },
  { site: 'dbg-eurex', name: 'Euro-Bund Futures (tabs)', url: `${EUREX}/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/euro-bund-futures-137298` },
  { site: 'dbg-com', name: 'Media library (carousel)', url: `${GROUP}/dbg-de/media/mediathek/mediathek` },
];

/**
 * Named exceptions, for third-party frames only (their markup is not ours to fix); our own
 * document and frames on our hosts are never excused, and any other third-party frame fails
 * until it is named here with a reason.
 */
export const FRAME_EXCEPTIONS = [
  { name: 'EQS (IR frames)', host: /(^|\.)equitystory\.com$/i, reason: 'share price and IR tools of EQS, embedded as frames' },
  { name: 'YouTube', host: /(^|\.)youtube(-nocookie)?\.com$/i, reason: 'the YouTube player in video blocks' },
];

const COUNTED = ['serious', 'critical'];

/**
 * axe results of a page's document (frame null) and its frames into { failing, excused }:
 * serious and critical violations only
 */
export function classify(results) {
  const failing = [];
  const excused = [];
  results.forEach(({ frame, violations }) => {
    const host = frame ? new URL(frame).host : null;
    const exception = host ? FRAME_EXCEPTIONS.find((e) => e.host.test(host)) : null;
    (violations || []).filter((x) => COUNTED.includes(x.impact)).forEach((x) => {
      const item = {
        rule: x.id,
        impact: x.impact,
        where: host ? `frame ${host}` : 'page',
        nodes: x.nodes.length,
        targets: x.nodes.map((n) => [].concat(n.target).join(' ')).slice(0, 5),
        help: x.help,
      };
      if (exception) excused.push({ ...item, exception: exception.name });
      else failing.push(item);
    });
  });
  return { failing, excused };
}

/** what fails: "page: rule (impact, n elements: targets)", or the page's error */
export function verdict(rows) {
  return rows.flatMap((row) => (row.error
    ? [`${row.name}: ${row.error}`]
    : row.failing.map((f) => `${row.name}: ${f.rule} (${f.impact}, ${f.nodes} element${f.nodes === 1 ? '' : 's'}: ${f.targets.join(', ')})`)));
}

/** the job summary: one row per page */
export function axeTable(rows) {
  const lines = [
    '| Page | Serious or critical (ours) | Excused (named third-party frames) |',
    '|---|---|---|',
    ...rows.map((row) => {
      if (row.error) return `| [${row.name}](${row.url}) | – | – | ${row.error} |`;
      const ours = row.failing.length
        ? `${row.failing.length} ❌ ${row.failing.map((f) => `${f.rule} (${f.impact}, ${f.nodes})`).join(', ')}`
        : '0';
      const excused = row.excused.length ? [...new Set(row.excused.map((e) => `${e.rule} (${e.exception})`))].join(', ') : '–';
      return `| [${row.name}](${row.url}) | ${ours} | ${excused} |`;
    }),
  ];
  return [...lines, '', `axe-core ${AXE_VERSION}, serious and critical violations; exceptions only for these third-party frames: ${FRAME_EXCEPTIONS.map((e) => `${e.name} (${e.reason})`).join('; ')}.`].join('\n');
}
