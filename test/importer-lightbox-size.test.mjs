import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pictureVariants } from '../tools/importer/lib/lightbox-size.js';

// order 166: www floats a picture beside the text at 346 px (float--left; in a quarter column, or
// the 346 px rendition inside the text); the import made it a full-width lightbox (Purpose 134 %,
// the explainers 111-127 % of www's height at 1280). Variant small sizes it as www does; natural
// keeps the file's own proportions, which www shows unless its rendition is a ratio crop.
test('pictureVariants: a floated quarter-column or 346 px picture is small, natural unless cropped', () => {
  assert.deepEqual(pictureVariants({ floatLeft: true, quarter: true, rendition: 'uncropped/346/0' }), ['small', 'natural']);
  assert.deepEqual(pictureVariants({ floatLeft: true, quarter: false, rendition: 'uncropped/346/0' }), ['small', 'natural']);
  assert.deepEqual(pictureVariants({ floatLeft: true, quarter: true, rendition: null }), ['small', 'natural'], 'the original file in a quarter column');
  assert.deepEqual(pictureVariants({ floatLeft: true, quarter: true, rendition: 'landscape_ratio5x3/346/208' }), ['small']);
});

test('pictureVariants: not floated, or a larger rendition outside a quarter column, stays as it is', () => {
  assert.deepEqual(pictureVariants({ floatLeft: false, quarter: true, rendition: 'uncropped/346/0' }), []);
  assert.deepEqual(pictureVariants({ floatLeft: true, quarter: false, rendition: 'uncropped/640/0' }), []);
  assert.deepEqual(pictureVariants({ floatLeft: true, quarter: false, rendition: null }), []);
  assert.deepEqual(pictureVariants({ floatLeft: true, rendition: 'nonsense' }), []);
  assert.deepEqual(pictureVariants(undefined), []);
});
