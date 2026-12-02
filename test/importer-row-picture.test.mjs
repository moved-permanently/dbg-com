import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowPicture } from '../tools/importer/lib/row-picture.js';

// order 140: www's picture beside a document's text is a lightbox block, with or without zoom: a
// teaser picture without the zoom container (Bildung: the "Bündnis Ökonomische Bildung" logo,
// 346 x 181 on www) was dropped in page-tab panels; a picture inside the rich text stays there
test('rowPicture: a zoomable picture or a teaser picture with an image, not inside the text', () => {
  assert.equal(rowPicture({ zoom: true, image: true }), true);
  assert.equal(rowPicture({ teaser: true, image: true }), true);
  assert.equal(rowPicture({ teaser: true, image: false }), false);
  assert.equal(rowPicture({ zoom: true, image: true, inText: true }), false);
  assert.equal(rowPicture({ teaser: true, image: true, inText: true }), false);
  assert.equal(rowPicture({}), false);
  assert.equal(rowPicture(undefined), false);
});
