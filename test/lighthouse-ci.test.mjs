/* order 99: Lighthouse in CI: medians of 3 mobile runs, thresholds, one named exception */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  median, scoresOf, medianScores, verdict, summaryTable, PAGES, THRESHOLDS, EXCEPTIONS, LIGHTHOUSE_VERSION,
} from '../tools/lighthouse/scores.mjs';

/** a Lighthouse result with the given category scores (0..1) and best-practices audits */
function lhr(url, {
  performance = 0.95, accessibility = 1, seo = 0.61, bp = null, deprecations = null,
} = {}) {
  const bpAudits = { 'is-on-https': 1, deprecations: 1, 'errors-in-console': 1 };
  if (deprecations) bpAudits.deprecations = 0;
  const audits = Object.fromEntries(Object.entries(bpAudits).map(([id, score]) => [id, { id, score }]));
  if (deprecations) audits.deprecations.details = { items: deprecations };
  const refs = Object.keys(bpAudits).map((id) => ({ id, weight: 1 }));
  const bpScore = bp ?? refs.reduce((s, r) => s + audits[r.id].score, 0) / refs.length;
  return {
    requestedUrl: url,
    finalDisplayedUrl: url,
    lighthouseVersion: '13.6.0',
    categories: {
      performance: { score: performance },
      accessibility: { score: accessibility },
      'best-practices': { score: bpScore, auditRefs: refs },
      seo: { score: seo },
    },
    audits,
  };
}
const EQS = [{ value: 'Unload event listeners are deprecated and will be removed.', source: { type: 'source-location', url: 'https://charts3.equitystory.com/js/_v3/vendor/post-message-v3.js', line: 59 } }];
const G = 'https://main--dbg-com--moved-permanently.aem.live';

test('median: the middle of 3 (and of any count)', () => {
  assert.equal(median([0.9, 0.7, 0.8]), 0.8);
  assert.equal(median([1, 3]), 2);
  assert.equal(median([5]), 5);
});

test('the pages, thresholds and the pinned Lighthouse version', () => {
  assert.match(LIGHTHOUSE_VERSION, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(THRESHOLDS, { performance: 85, accessibility: 95, 'best-practices': 90 });
  assert.equal(PAGES.filter((p) => p.site === 'dbg-com').length, 4);
  assert.equal(PAGES.filter((p) => p.site === 'dbg-eurex').length, 8, '4 English and 4 German (order 151)');
  PAGES.forEach((p) => assert.match(p.url, /^https:\/\/main--dbg-(com|eurex)--moved-permanently\.aem\.live\//));
  assert.equal(EXCEPTIONS.length, 1, 'one named exception, not a lower bar');
  assert.deepEqual([EXCEPTIONS[0].path, EXCEPTIONS[0].category, EXCEPTIONS[0].audit], ['/dbg-de/investor-relations', 'best-practices', 'deprecations']);
});

test('scoresOf: 0..100; the EQS unload listener on Investor Relations is excused, nothing else', () => {
  assert.deepEqual(scoresOf(lhr(`${G}/dbg-de`)), {
    performance: 95, accessibility: 100, 'best-practices': 100, seo: 61, excused: [],
  });
  // IR: only the EQS unload listener: best practices without the deprecations audit
  const ir = scoresOf(lhr(`${G}/dbg-de/investor-relations`, { deprecations: EQS }));
  assert.equal(ir['best-practices'], 100);
  assert.equal(ir.excused.length, 1);
  assert.match(ir.excused[0], /EQS/);
  // IR with another deprecation as well: counts in full
  const other = [...EQS, { value: 'Some other API is deprecated', source: { url: 'https://main--dbg-com--moved-permanently.aem.live/scripts/x.js' } }];
  const irOther = scoresOf(lhr(`${G}/dbg-de/investor-relations`, { deprecations: other }));
  assert.equal(irOther['best-practices'], 67);
  assert.deepEqual(irOther.excused, []);
  // the same EQS warning on another page: no exception there
  assert.equal(scoresOf(lhr(`${G}/dbg-de`, { deprecations: EQS }))['best-practices'], 67);
});

test('medianScores: the median per category over the runs; excused if any run needed it', () => {
  const runs = [
    lhr(`${G}/dbg-de`, { performance: 0.8 }),
    lhr(`${G}/dbg-de`, { performance: 0.9 }),
    lhr(`${G}/dbg-de`, { performance: 0.86 }),
  ].map((r) => scoresOf(r));
  assert.deepEqual(medianScores(runs), {
    performance: 86, accessibility: 100, 'best-practices': 100, seo: 61, excused: [], runs: 3,
  });
});

test('verdict: fails only under the thresholds; summaryTable lists every page', () => {
  const rows = [
    { name: 'Home DE', url: `${G}/dbg-de`, scores: { performance: 86, accessibility: 100, 'best-practices': 100, seo: 61, excused: [], runs: 3 } },
    { name: 'IR', url: `${G}/dbg-de/investor-relations`, scores: { performance: 84, accessibility: 94, 'best-practices': 100, seo: 61, excused: ['deprecations: EQS unload listener'], runs: 3 } },
    { name: 'Broken', url: `${G}/x`, error: 'Lighthouse did not finish' },
  ];
  assert.deepEqual(verdict(rows), [
    'IR: performance 84 < 85',
    'IR: accessibility 94 < 95',
    'Broken: Lighthouse did not finish',
  ]);
  assert.deepEqual(verdict(rows.slice(0, 1)), []);
  const table = summaryTable(rows);
  assert.match(table, /^\| Page \| Performance \| Accessibility \| Best practices \| SEO \|/m);
  assert.match(table, /\| \[Home DE\]\(https:\/\/main--dbg-com--moved-permanently\.aem\.live\/dbg-de\) \| 86 \| 100 \| 100 \| 61 \|/);
  assert.match(table, /\| 84 ❌ \| 94 ❌ \| 100\* \|/);
  assert.match(table, /\* excused: deprecations: EQS unload listener/);
  assert.match(table, /Broken.*Lighthouse did not finish/);
});
