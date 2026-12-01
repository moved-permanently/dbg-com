import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resultPages, mergeHits } from '../tools/importer/lib/glossary.js';

test('resultPages: the number of result pages from the count line of the www search list', () => {
  assert.equal(resultPages('589 results', 20), 30);
  assert.equal(resultPages('752 Ergebnisse', 20), 38);
  assert.equal(resultPages('20 results', 20), 1);
  assert.equal(resultPages('1.234 Ergebnisse', 20), 62, 'thousands mark');
  assert.equal(resultPages('', 20), 1, 'no count: the first page only');
});

test('mergeHits: all pages in order, each term once (by its link)', () => {
  const p1 = [{ href: '/a', title: 'A', text: 'a' }, { href: '/b', title: 'B', text: 'b' }];
  const p2 = [{ href: '/b', title: 'B', text: 'b' }, { href: '/c', title: 'C', text: '' }];
  assert.deepEqual(mergeHits([p1, p2]).map((h) => h.href), ['/a', '/b', '/c']);
  assert.deepEqual(mergeHits([]), []);
  assert.deepEqual(mergeHits([[{ href: '', title: 'x', text: '' }]]), [], 'a hit without a link is left out');
});
