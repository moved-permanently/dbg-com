import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlineLevels } from '../tools/importer/transformers/eurex-cleanup.js';

// German home (order 137): the link list beside the tabs (Find it fast, h2) comes before the tab
// panels in the document but renders after them, so the panels' news titles (h3) followed the h1
test('outlineLevels: a skipped heading keeps its level and is no parent for the ones after it', () => {
  assert.deepEqual(outlineLevels([1, 2, 3, 3], [false, true, false, false]), [1, 2, 2, 2]);
  assert.deepEqual(outlineLevels([1, 3, 4], [false, true, false]), [1, 3, 2]);
});

test('outlineLevels: without a skip list (or skipping nothing) as before', () => {
  assert.deepEqual(outlineLevels([1, 2, 3, 3]), [1, 2, 3, 3]);
  assert.deepEqual(outlineLevels([1, 2, 3, 3], []), [1, 2, 3, 3]);
  assert.deepEqual(outlineLevels([1, 3, 3], [false, false, false]), [1, 2, 2]);
});
