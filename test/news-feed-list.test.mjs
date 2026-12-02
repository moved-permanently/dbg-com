import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  searchOption, listState, listSearch, filterItems, pageSlice, pagerItems, countLabel, listLabels,
} from '../blocks/news-feed/list.js';

const ITEMS = [
  { title: 'Deutsche Börse AG: Unconditional clearance of Allfunds acquisition', tags: ['Ad-hoc'], date: '2026-11-27' },
  { title: 'Deutsche Börse AG launches convertible bonds', tags: [], date: '2026-09-05' },
  { title: 'Börsengang: Ergebnis der Prüfung', tags: ['Börse'], date: '2025-01-01' },
];

test('searchOption: on (field, count, pages), pages (count and pages only), else off', () => {
  assert.equal(searchOption('on'), 'on');
  assert.equal(searchOption(' ON '), 'on');
  assert.equal(searchOption('yes'), 'on');
  assert.equal(searchOption('pages'), 'pages');
  assert.equal(searchOption(''), '');
  assert.equal(searchOption(undefined), '');
  assert.equal(searchOption('off'), '');
});

test('listState / listSearch: ?q= and page= in the address, other parameters kept, defaults left out', () => {
  // q and page (order 101); per and sort came in order 155 (test/news-feed-sort.test.mjs)
  const qp = (search) => { const { q, page } = listState(search); return { q, page }; };
  assert.deepEqual(qp('?q=allfunds&page=2'), { q: 'allfunds', page: 2 });
  assert.deepEqual(qp('?page=0&x=1'), { q: '', page: 1 });
  assert.deepEqual(qp(''), { q: '', page: 1 });
  assert.deepEqual(qp('?page=abc'), { q: '', page: 1 });
  assert.equal(listSearch({ q: 'börse ag', page: 3 }, '?utm=x'), '?utm=x&q=b%C3%B6rse+ag&page=3');
  assert.equal(listSearch({ q: '', page: 1 }, '?q=old&page=4&utm=x'), '?utm=x');
  assert.equal(listSearch({ q: '  ', page: 1 }, ''), '');
});

test('filterItems: every word of the query in the title or a tag, case and accents ignored', () => {
  assert.equal(filterItems(ITEMS, '').length, 3);
  assert.deepEqual(filterItems(ITEMS, 'allfunds').map((i) => i.date), ['2026-11-27']);
  assert.deepEqual(filterItems(ITEMS, 'deutsche AG').map((i) => i.date), ['2026-11-27', '2026-09-05']);
  assert.deepEqual(filterItems(ITEMS, 'borse').map((i) => i.date), ['2026-11-27', '2026-09-05', '2025-01-01']);
  assert.deepEqual(filterItems(ITEMS, 'ad-hoc').map((i) => i.date), ['2026-11-27']);
  assert.deepEqual(filterItems(ITEMS, 'nothing here'), []);
  assert.deepEqual(filterItems(undefined, 'x'), []);
});

test('pageSlice: the items of a page, the page kept within 1…pages', () => {
  assert.deepEqual(pageSlice(43, 1, 10), {
    page: 1, pages: 5, start: 0, end: 10,
  });
  assert.deepEqual(pageSlice(43, 5, 10), {
    page: 5, pages: 5, start: 40, end: 43,
  });
  assert.deepEqual(pageSlice(43, 9, 10), {
    page: 5, pages: 5, start: 40, end: 43,
  });
  assert.deepEqual(pageSlice(0, 2, 10), {
    page: 1, pages: 1, start: 0, end: 0,
  });
});

test('pagerItems: www numbering, first and last always, gaps as …', () => {
  assert.deepEqual(pagerItems(1, 1), [1]);
  assert.deepEqual(pagerItems(1, 4), [1, 2, 3, 4]);
  assert.deepEqual(pagerItems(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pagerItems(1, 29), [1, 2, 3, 4, 5, '…', 29]);
  assert.deepEqual(pagerItems(15, 29), [1, '…', 14, 15, 16, '…', 29]);
  assert.deepEqual(pagerItems(29, 29), [1, '…', 25, 26, 27, 28, 29]);
});

test('countLabel and listLabels: the page language (German default)', () => {
  assert.equal(countLabel(43, 'de'), '43 Ergebnisse');
  assert.equal(countLabel(1, 'de'), '1 Ergebnis');
  assert.equal(countLabel(40, 'en'), '40 results');
  assert.equal(countLabel(1, 'en-GB'), '1 result');
  assert.equal(countLabel(0, 'en'), '0 results');
  assert.equal(listLabels('en').search, 'Search');
  assert.equal(listLabels('de').search, 'Suchen');
  assert.equal(listLabels('de').reset, 'Reset');
  assert.equal(listLabels('fr').page(2), 'Seite 2');
  assert.equal(listLabels('en').page(2), 'Page 2');
});

/* order 117: the API's total beside the items the list holds (the last 12 months of 3,527) */
test('countLabel with the www total: "91 von 3.571 Ergebnissen" / "91 of 3,571 results"', () => {
  assert.equal(countLabel(91, 'de', 3571), '91 von 3.571 Ergebnissen');
  assert.equal(countLabel(90, 'en', 3527), '90 of 3,527 results');
  assert.equal(countLabel(10, 'en-GB', 43), '10 of 43 results');
  assert.equal(countLabel(1, 'de', 12), '1 von 12 Ergebnissen');
});

test('countLabel: no total, or not more than the list holds -> the plain count', () => {
  assert.equal(countLabel(43, 'de', 43), '43 Ergebnisse');
  assert.equal(countLabel(43, 'de', 40), '43 Ergebnisse');
  assert.equal(countLabel(5, 'en', undefined), '5 results');
  assert.equal(countLabel(1200, 'de'), '1.200 Ergebnisse');
  assert.equal(countLabel(1200, 'en', 'x'), '1,200 results');
});
