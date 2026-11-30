import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headingLevels } from '../tools/importer/lib/headings.js';

test('headingLevels: no heading more than one level below the one before it (Lighthouse heading-order)', () => {
  assert.deepEqual(headingLevels([1, 3, 3, 2, 4]), [1, 2, 2, 2, 3]);
  assert.deepEqual(headingLevels([1, 2, 3, 2, 3, 3]), [1, 2, 3, 2, 3, 3], 'a correct outline stays');
  assert.deepEqual(headingLevels([1, 4, 5, 2]), [1, 2, 3, 2]);
  assert.deepEqual(headingLevels([2, 3]), [2, 3], 'the first heading keeps its level');
  assert.deepEqual(headingLevels([]), []);
});
