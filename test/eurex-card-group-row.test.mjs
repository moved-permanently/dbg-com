import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardGroupColumns } from '../tools/importer/parsers/eurex-utils.js';

// order 160: TRF Focus Day shows six video cards two per row on www: each card is its own
// card group in a half-width column; imported group by group they stacked one per row
test('cardGroupColumns: columns that each hold a one-card group become one teaser row', () => {
  assert.equal(cardGroupColumns([1, 1]), 2);
  assert.equal(cardGroupColumns([1, 1, 1]), 3);
});

test('cardGroupColumns: anything else stays group by group (0)', () => {
  assert.equal(cardGroupColumns([1]), 0);
  assert.equal(cardGroupColumns([2, 1]), 0);
  assert.equal(cardGroupColumns([1, 0]), 0);
  assert.equal(cardGroupColumns([]), 0);
  assert.equal(cardGroupColumns([1, 1, 1, 1, 1]), 0);
});
