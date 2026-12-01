import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowVariants } from '../tools/importer/parsers/eurex-card-row.js';

test('rowVariants: all-navy and all-default rows as before', () => {
  assert.deepEqual(rowVariants(['highlight', 'highlight']), ['cols-2', 'special', 'blue']);
  assert.deepEqual(rowVariants(['default', 'default', 'default']), ['cols-3', 'special']);
  assert.deepEqual(rowVariants(['list', 'default']), ['cols-2']);
});

test('rowVariants: a mixed row names each navy card by its place (FX, home, VSTOXX)', () => {
  assert.deepEqual(rowVariants(['highlight', 'default']), ['cols-2', 'highlight-1']);
  assert.deepEqual(rowVariants(['list', 'highlight', 'default']), ['cols-3', 'highlight-2']);
  assert.deepEqual(rowVariants(['highlight', 'default', 'highlight']), ['cols-3', 'highlight-1', 'highlight-3']);
  assert.deepEqual(rowVariants(['background', 'highlight']), ['cols-2', 'highlight-2']);
});

test('rowVariants: more than four cards keep cols-4; an empty row is cols-1', () => {
  assert.deepEqual(rowVariants(['highlight', 'default', 'highlight', 'small', 'default']),
    ['cols-4', 'highlight-1', 'highlight-3']);
  assert.deepEqual(rowVariants([]), ['cols-1']);
});
