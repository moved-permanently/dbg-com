import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naturalCards } from '../tools/importer/lib/teaser-natural.js';

// order 146: the teaser-grid variant natural (a picture at its own size, in a paragraph box) is for
// pictures inside the card's text without a ratio class (25 Jahre IPO: the key-figure GIFs in
// .teaser-innerContent p). A card's own teaser picture (.teaser-textbox-picture: the annual report
// covers of Geschäftsberichtsarchiv / Annual Report Archive) is a full-width picture at the card's
// top, as on www; marked natural it sat 16 / 17 px low (390 / 1280)
test('naturalCards: a picture in the card text without a ratio class', () => {
  assert.equal(naturalCards([{ ratio: false, inText: true }]), true);
});

test('naturalCards: the card\'s own teaser picture is not natural, with or without a ratio class', () => {
  assert.equal(naturalCards([{ ratio: false, inText: false }]), false);
  assert.equal(naturalCards([{ ratio: true, inText: false }]), false);
});

test('naturalCards: a picture with a ratio class is not natural, also in the text', () => {
  assert.equal(naturalCards([{ ratio: true, inText: true }]), false);
});

test('naturalCards: the grid\'s first picture decides; no pictures, no variant', () => {
  assert.equal(naturalCards([{ ratio: false, inText: false }, { ratio: false, inText: true }]), false);
  assert.equal(naturalCards([{ ratio: false, inText: true }, { ratio: false, inText: false }]), true);
  assert.equal(naturalCards([]), false);
  assert.equal(naturalCards(), false);
});
