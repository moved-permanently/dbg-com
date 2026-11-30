import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionMetadata } from '../scripts/section-metadata.js';

test('style becomes section classes, one per comma-separated value', () => {
  assert.deepEqual(sectionMetadata([['style', 'side-by-side']]), { classes: ['side-by-side'], data: {} });
  assert.deepEqual(sectionMetadata([['Style', 'Side by Side, Dark ']]).classes, ['side-by-side', 'dark']);
});

test('other rows become data attributes (camelCase keys), empty rows are ignored', () => {
  assert.deepEqual(sectionMetadata([['Background Image', 'x.png'], ['', ''], ['style', '']]), {
    classes: [], data: { backgroundImage: 'x.png' },
  });
});

test('no rows, no changes', () => {
  assert.deepEqual(sectionMetadata([]), { classes: [], data: {} });
  assert.deepEqual(sectionMetadata(), { classes: [], data: {} });
});
