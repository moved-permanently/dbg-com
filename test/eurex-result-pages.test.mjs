import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as RP from '../tools/importer/parsers/eurex-data-placeholders.js';
import { importWords } from '../tools/importer/parsers/eurex-utils.js';

const { resultPageNums } = RP;

// order 137: www's pagination shows pages 1-5 and the last; following only those left out the
// middle (ISV & Service Provider: 51 of 91 vendors, the middle of the alphabet missing)
test('resultPageNums: every page after the first, up to the last www links, without gaps', () => {
  // www counts pages from 0 (page 2 is pageNum=1); ISV: pages 2-5 and the last (pageNum 9) shown
  assert.deepEqual(resultPageNums([1, 2, 3, 4, 9]), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(resultPageNums([1]), [1]);
  assert.deepEqual(resultPageNums([]), []);
  assert.deepEqual(resultPageNums([0]), []);
});

test('resultPageNums: at most 10 pages (100 entries) with the first; Suspension Reports has 53', () => {
  assert.deepEqual(resultPageNums([1, 2, 3, 4, 52]), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(resultPageNums([1, 2, 3], 3), [1, 2]);
});

test('importWords: the line under a list cut short, in the page language', () => {
  assert.equal(importWords('de').allOnWww(524), 'Alle 524 Ergebnisse auf www.eurex.com');
  assert.equal(importWords('en').allOnWww(524), 'All 524 results on www.eurex.com');
});

// Production Newsboard shows 100 results per page on www: 10 pages were 1,000 cards
test('resultTotal: the number in www\'s result counter, German and English separators', () => {
  const { resultTotal } = RP;
  assert.equal(resultTotal('130.524 Ergebnisse'), 130524);
  assert.equal(resultTotal('3,963 results'), 3963);
  assert.equal(resultTotal('91 Ergebnisse'), 91);
  assert.equal(resultTotal(''), 0);
  assert.equal(resultTotal('Ergebnisse'), 0);
});
