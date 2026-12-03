import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spanCells } from '../tools/importer/lib/table-spans.js';

// order 176: www's segment table on "Geschäft mit Nachhaltigkeitsbezug" / "Sustainability-related
// Business" spans a segment label over two columns (colspan="2": Fund Services, Securities
// Services). The block had no spans, so the text landed in the second column, which took 419 px
// instead of www's 121 and the table grew from 1424 to 2000 px at 1280. A spanning cell is
// followed by empty cells for the columns it covers, so the text stays in its column.
test('spanCells: a cell spanning two columns is followed by one empty cell', () => {
  assert.deepEqual(spanCells([[1, 1, 1], [2, 1]]), [[0, 1, 2], [0, null, 1]]);
});

test('spanCells: wider spans, spans in the middle and at the end', () => {
  assert.deepEqual(spanCells([[3]]), [[0, null, null]]);
  assert.deepEqual(spanCells([[1, 2, 1]]), [[0, 1, null, 2]]);
  assert.deepEqual(spanCells([[1, 2]]), [[0, 1, null]]);
});

test('spanCells: rows without spans and missing or odd values stay as they are', () => {
  assert.deepEqual(spanCells([[1, 1], []]), [[0, 1], []]);
  assert.deepEqual(spanCells([[undefined, 0, NaN, -2, '2']]), [[0, 1, 2, 3, 4, null]]);
  assert.deepEqual(spanCells([]), []);
  assert.deepEqual(spanCells(), []);
});

test('spanCells: an absurd span is capped (a broken www attribute does not make 1000 cells)', () => {
  assert.equal(spanCells([[1000]])[0].length, 20);
});
