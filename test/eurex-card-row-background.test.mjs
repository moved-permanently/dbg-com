import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundVariants } from '../tools/importer/parsers/eurex-card-row.js';

test('backgroundVariants: each picture card of a row (www .dbx-card--background) by its place', () => {
  // QIS: Watch on-demand beside the navy Expert Q&A; Interest Rate Derivatives: four in a row
  assert.deepEqual(backgroundVariants(['background', 'highlight']), ['bg-1']);
  assert.deepEqual(backgroundVariants(['background', 'background', 'background', 'background']), ['bg-1', 'bg-2', 'bg-3', 'bg-4']);
  assert.deepEqual(backgroundVariants(['default', 'background', 'list']), ['bg-2']);
});

test('backgroundVariants: rows without picture cards get none', () => {
  assert.deepEqual(backgroundVariants(['highlight', 'default']), []);
  assert.deepEqual(backgroundVariants(['picture', 'video']), []);
  assert.deepEqual(backgroundVariants([]), []);
});
