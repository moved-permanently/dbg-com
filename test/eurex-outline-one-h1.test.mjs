import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlineLevels } from '../tools/importer/transformers/eurex-cleanup.js';

test('outlineLevels: one h1 per page, a later h1 becomes h2 and its sub-headings follow', () => {
  // Eurex PLP: page title, intro h2s, then a video teaser the source marks as h1
  assert.deepEqual(outlineLevels([1, 2, 2, 1, 2]), [1, 2, 2, 2, 2]);
  assert.deepEqual(outlineLevels([1, 1]), [1, 2]);
  assert.deepEqual(outlineLevels([1, 3, 1, 3]), [1, 2, 2, 3]);
});

test('outlineLevels: the first h1 stays h1 wherever it is', () => {
  assert.deepEqual(outlineLevels([2, 1, 2]), [2, 1, 2]);
  assert.deepEqual(outlineLevels([1, 2, 3]), [1, 2, 3]);
});
