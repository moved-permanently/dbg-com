import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spanSlots } from '../tools/importer/parsers/eurex-utils.js';

// the German online market statistics (order 137): a product group spans its two rows
// (Gehandelte Kontrakte, Open Interest), so the second row has two cells fewer
test('spanSlots: a cell spanning two rows keeps its column free in the next row', () => {
  assert.deepEqual(spanSlots([
    [1, 1, 1, 1],
    [2, 1, 1, 1],
    [1, 1, 1],
  ]), [
    [0, 1, 2, 3],
    [0, 1, 2, 3],
    [-1, 0, 1, 2],
  ]);
});

test('spanSlots: two spanning cells side by side, then a plain row again', () => {
  assert.deepEqual(spanSlots([
    [2, 2, 1, 1],
    [1, 1],
    [1, 1, 1, 1],
  ]), [
    [0, 1, 2, 3],
    [-1, -1, 0, 1],
    [0, 1, 2, 3],
  ]);
});

test('spanSlots: a span of three rows, and a span reaching past the last row', () => {
  assert.deepEqual(spanSlots([[3, 1], [1], [1], [1, 5]]), [[0, 1], [-1, 0], [-1, 0], [0, 1]]);
  assert.deepEqual(spanSlots([[1, 9]]), [[0, 1]]);
});

test('spanSlots: without rowspans every row is its cells in order; nothing, or 0 and NaN spans, count as 1', () => {
  assert.deepEqual(spanSlots([[1, 1], [1]]), [[0, 1], [0]]);
  assert.deepEqual(spanSlots([]), []);
  assert.deepEqual(spanSlots([[0, Number.NaN], [1, 1]]), [[0, 1], [0, 1]]);
});
