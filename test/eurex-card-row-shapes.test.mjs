import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeVariants } from '../tools/importer/parsers/eurex-card-row.js';

test('shapeVariants: each card with www shapes (.dbx-card--shape) by its place', () => {
  // home: Find it fast (list), Ready for credit? (navy, shapes), Eurex continues ... (grey, shapes)
  assert.deepEqual(shapeVariants([false, true, true]), ['shape-2', 'shape-3']);
  assert.deepEqual(shapeVariants([true, false]), ['shape-1']);
});

test('shapeVariants: a row without shapes adds nothing', () => {
  assert.deepEqual(shapeVariants([false, false]), []);
  assert.deepEqual(shapeVariants([]), []);
});
