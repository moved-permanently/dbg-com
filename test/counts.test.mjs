import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countText } from '../scripts/counts.js';

// order 168b: counts in the Import Center (monitor, run titles) and in the vendor-list and
// suspension-list blocks carry the page language's thousands separator: the plan 250 line read
// "Vendor list: 129 vendors, 2603 vendor products"; the monitor is English (2,603), German pages
// write 2.603. One function for the blocks and the Worker's run titles.
test('countText: English and German thousands separators', () => {
  assert.equal(countText(2603), '2,603');
  assert.equal(countText(2603, 'en'), '2,603');
  assert.equal(countText(2603, 'de'), '2.603');
  assert.equal(countText(3060, 'en'), '3,060');
  assert.equal(countText(1234567, 'de'), '1.234.567');
  assert.equal(countText(999, 'en'), '999');
  assert.equal(countText(0, 'de'), '0');
});

test('countText: numbers given as text, other languages and no number', () => {
  assert.equal(countText('5557', 'en'), '5,557');
  assert.equal(countText(2603, 'de-DE'), '2.603');
  assert.equal(countText(2603, 'fr'), '2,603', 'anything not German is the English form');
  assert.equal(countText(null), '0');
  assert.equal(countText('n/a'), '0');
});
