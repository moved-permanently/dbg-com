import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTextBox } from '../tools/importer/lib/teaser-box.js';

// order 131: a lone www teaser card without its own picture is rich text in a box and becomes page
// content; a picture inside its rich text (Inklusion's quote portrait) does not make it a card: as
// a card the four-column grid squeezed the text into a 280 px column and the quote stayed a raw table
test('isTextBox: one card, no picture of its own', () => {
  assert.equal(isTextBox({ cards: 1, ownImages: 0 }), true);
  assert.equal(isTextBox({ cards: 1, ownImages: 0, richTextImages: 1 }), true);
  assert.equal(isTextBox({ cards: 1, ownImages: 1 }), false);
  assert.equal(isTextBox({ cards: 2, ownImages: 0 }), false);
  assert.equal(isTextBox({ cards: 0, ownImages: 0 }), false);
  assert.equal(isTextBox({}), false);
  assert.equal(isTextBox(undefined), false);
});
