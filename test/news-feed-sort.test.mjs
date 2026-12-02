import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  listState, listSearch, sortItems, PER_PAGE, SORTS,
} from '../blocks/news-feed/list.js';

// order 155: www's IR announcement lists offer "Ergebnisse pro Seite" (10, 25, 50; 10 chosen) and
// "Sortieren" (date or title, ascending or descending; date descending chosen) above the pager. The
// list keeps both in the address like the search term and the page (?per=25&sort=title-asc).
const items = [
  { title: 'Beta', date: '2026-10-15' },
  { title: 'alpha', date: '2026-11-17' },
  { title: 'Gamma', date: '2026-09-01' },
  { title: 'Äpfel', date: '2026-10-15', time: '2026-10-15T09:00:00Z' },
];

test('PER_PAGE and SORTS: www\'s choices, date descending first', () => {
  assert.deepEqual(PER_PAGE, [10, 25, 50]);
  assert.deepEqual(SORTS, ['date-desc', 'date-asc', 'title-asc', 'title-desc']);
});

test('listState: per and sort from the address, else the list\'s own size and date descending', () => {
  assert.deepEqual(listState('?per=25&sort=title-asc', 10), {
    q: '', page: 1, per: 25, sort: 'title-asc',
  });
  assert.deepEqual(listState('', 10), {
    q: '', page: 1, per: 10, sort: 'date-desc',
  });
  assert.deepEqual(listState('?per=7&sort=random', 10), {
    q: '', page: 1, per: 10, sort: 'date-desc',
  });
  assert.deepEqual(listState('?q=bond&page=3'), {
    q: 'bond', page: 3, per: 10, sort: 'date-desc',
  });
});

test('listSearch: per and sort only when they differ from the list\'s defaults', () => {
  assert.equal(listSearch({
    q: '', page: 1, per: 10, sort: 'date-desc',
  }, '', 10), '');
  assert.equal(listSearch({
    q: '', page: 2, per: 25, sort: 'title-asc',
  }, '?x=1', 10), '?x=1&page=2&per=25&sort=title-asc');
  assert.equal(listSearch({
    q: 'eqs', page: 1, per: 10, sort: 'date-asc',
  }, '?per=50&sort=title-desc', 10), '?q=eqs&sort=date-asc');
  // the order-101 call without per and sort still works
  assert.equal(listSearch({ q: 'eqs', page: 2 }, ''), '?q=eqs&page=2');
});

test('sortItems: by date (time first, then date) and by title (case and accents folded), stable', () => {
  assert.deepEqual(sortItems(items, 'date-desc').map((i) => i.title), ['alpha', 'Äpfel', 'Beta', 'Gamma']);
  assert.deepEqual(sortItems(items, 'date-asc').map((i) => i.title), ['Gamma', 'Beta', 'Äpfel', 'alpha']);
  assert.deepEqual(sortItems(items, 'title-asc').map((i) => i.title), ['alpha', 'Äpfel', 'Beta', 'Gamma']);
  assert.deepEqual(sortItems(items, 'title-desc').map((i) => i.title), ['Gamma', 'Beta', 'Äpfel', 'alpha']);
});

test('sortItems: the feed\'s order for date descending without dates, nothing changed in place', () => {
  const plain = [{ title: 'b' }, { title: 'a' }];
  assert.deepEqual(sortItems(plain, 'date-desc'), plain);
  const copy = items.slice();
  sortItems(items, 'title-asc');
  assert.deepEqual(items, copy);
  assert.deepEqual(sortItems(null, 'date-desc'), []);
});
