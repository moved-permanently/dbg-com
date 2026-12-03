import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pictureVariants } from '../tools/importer/lib/lightbox-size.js';

// order 166: www floats a picture beside the text as its 346 px rendition (float--left); the import
// made it a full-width lightbox (Purpose 134 %, the explainers 111-127 % of www's height at 1280).
// Variant small sizes it as www does; natural keeps the file's own proportions, which www shows
// unless its rendition is a ratio crop. The original file www draws at its own size, also in a
// quarter-column grid item (Börsengeschichte's actors graphic: 690 px on www, 346 when made small).
test('pictureVariants: a floated 346 px rendition is small, natural unless cropped', () => {
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: 'uncropped/346/0' }), ['small', 'natural']);
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: 'landscape_ratio5x3/346/208' }), ['small']);
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: 'uncropped/300/0' }), ['small', 'natural']);
});

test('pictureVariants: not floated, a larger rendition or the original file stays as it is', () => {
  assert.deepEqual(pictureVariants({ floatLeft: false, rendition: 'uncropped/346/0' }), []);
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: 'uncropped/640/0' }), []);
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: null }), [], 'the original file, also in a quarter column');
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: 'nonsense' }), []);
  assert.deepEqual(pictureVariants(undefined), []);
});
