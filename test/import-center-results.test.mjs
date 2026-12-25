/* the import monitor says where an import's result shows: the links per target of a plan (the page
   a run published first), none for a test plan, and the announcements to choose from in "Hand an
   announcement back to editors". Invented titles. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resultLinks, NOTHING_PUBLISHED } from '../blocks/import-center/results-core.js';
import { suggestionRows, loadSuggestions, SUGGESTIONS_URL } from '../blocks/import-center/release-core.js';
import { planRows } from '../blocks/import-center/plans-core.js';
import { TARGETS } from '../tools/workers/dbg-edge/src/import/plan-targets.js';
import '../tools/workers/dbg-edge/src/plans.js';

const DBG = 'https://deutsche-boerse.goeslive.today';
const EUREX = 'https://eurex.goeslive.today';

test('resultLinks: a suspensions file gives its own notice, then the list', () => {
  const url = `${DBG}/dbg-de/feeds/aussetzung/2026-12-02-1`;
  assert.deepEqual(resultLinks({ target: 'suspensions', url }), [
    { text: 'The page this file published', href: url },
    { text: 'Suspension of price determination', href: `${DBG}/dbg-en/markets-services/trading/suspension-of-price-determination` },
  ]);
});

test('resultLinks: a Eurex report gives its day page, then the overview', () => {
  const url = `${EUREX}/ex-en/data/statistics/trading-statistics/daily-trading-volumes/2026-12-23`;
  assert.deepEqual(resultLinks({ target: 'eurex-trading-volumes', url }).map((l) => l.href), [
    url, `${EUREX}/ex-en/data/statistics/trading-statistics/daily-trading-volumes`,
  ]);
});

test('resultLinks: the vendor files show in the vendor list, whatever url the run answers', () => {
  ['md-products', 'md-vendors', 'md-vendor-master'].forEach((target) => {
    assert.deepEqual(resultLinks({ target, url: `${DBG}/dbg-de/maerkte-services/ps-marktdaten/vendorlist` }), [
      { text: 'Vendor list', href: `${DBG}/dbg-en/markets-services/ps-market-data/vendorlist` },
    ]);
  });
});

test('resultLinks: every target the Worker registers has a place, only the test plans have none', () => {
  Object.keys(TARGETS).filter((target) => target !== 'noop').forEach((target) => {
    assert.ok(resultLinks({ target }).length > 0, target);
  });
  assert.deepEqual(resultLinks({ target: 'noop' }), []);
  assert.deepEqual(resultLinks({ feed: 'xetra-instruments' }).map((l) => l.text), ['Product search']);
  assert.deepEqual(resultLinks(), []);
  assert.equal(NOTHING_PUBLISHED, 'This test plan only counts the rows. It publishes nothing.');
});

test('planRows: every plan carries the links to its results', () => {
  const [drop, list, none] = planRows({
    items: [
      { plan: 'Testdaten', feed: 'connector', number: 394, connector: 'xls', target: 'suspensions', state: 'drop' },
      { plan: 'Testdaten Xetra', feed: 'xetra-instruments', state: 'waiting' },
      { plan: 'Testdaten noop', feed: 'connector', number: 9900, connector: 'csv', target: 'noop', state: 'drop' },
    ],
  });
  assert.deepEqual(drop.results.map((l) => l.text), ['Suspension of price determination']);
  assert.deepEqual(list.results.map((l) => l.text), ['Product search']);
  assert.deepEqual(none.results, []);
});

test('suggestionRows: the newest announcements with a page on the showcase, by path', () => {
  const page = `${DBG}/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings/testdaten-ag-1`;
  assert.deepEqual(suggestionRows({
    items: [
      { date: '2026-12-17', title: 'Testdaten AG', showcaseUrl: page },
      { date: '2026-12-16', title: 'Not copied yet' },
      { date: '2026-12-15', title: 'Elsewhere', showcaseUrl: 'https://www.example.com/a' },
    ],
  }), [{ title: 'Testdaten AG', date: '17 Dec 2026', path: new URL(page).pathname }]);
  assert.deepEqual(suggestionRows(null), []);
});

test('loadSuggestions: three at most from the news route, none when it fails', async () => {
  const calls = [];
  const items = [1, 2, 3, 4].map((n) => ({ date: '2026-12-17', title: `Testdaten ${n}`, showcaseUrl: `${DBG}/dbg-en/a/${n}` }));
  const rows = await loadSuggestions(async (url) => {
    calls.push(url);
    return new Response(JSON.stringify({ items }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  assert.deepEqual(calls, [SUGGESTIONS_URL]);
  assert.deepEqual(rows.map((r) => r.path), ['/dbg-en/a/1', '/dbg-en/a/2', '/dbg-en/a/3']);
  assert.deepEqual(await loadSuggestions(async () => { throw new TypeError('Failed to fetch'); }), []);
});
