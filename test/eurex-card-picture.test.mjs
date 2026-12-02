import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardKeepsPicture, breaksAsSpaces } from '../tools/importer/parsers/eurex-utils.js';

// order 156: Derivatives Insights Asia's "Global Markets Asian Perspective" is a light card with a
// picture on www (dbx-card--default dbx-card--picture); the import left its picture out
test('cardKeepsPicture: a picture card keeps its picture, light or not', () => {
  assert.equal(cardKeepsPicture(['dbx-card', 'dbx-card--default', 'dbx-card--medium', 'dbx-card--picture']), true);
  assert.equal(cardKeepsPicture(['dbx-card', 'dbx-card--picture']), true);
  assert.equal(cardKeepsPicture(['dbx-card', 'dbx-card--background']), true);
});

test('cardKeepsPicture: navy and plain light cards stay without one, as before', () => {
  assert.equal(cardKeepsPicture(['dbx-card', 'dbx-card--highlight']), false);
  assert.equal(cardKeepsPicture(['dbx-card', 'dbx-card--default']), false);
  assert.equal(cardKeepsPicture([]), true);
});

// the same card's title is "Global Markets<br>Asian Perspective": read as text it was one word
test('breaksAsSpaces: a line break in a heading separates its words', () => {
  assert.equal(breaksAsSpaces('Global Markets<br>Asian Perspective'), 'Global Markets Asian Perspective');
  assert.equal(breaksAsSpaces('Global Markets <br/> Asian Perspective'), 'Global Markets Asian Perspective');
  assert.equal(breaksAsSpaces('One line'), 'One line');
});
