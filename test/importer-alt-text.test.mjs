import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altText } from '../tools/importer/lib/alt-text.js';

// order 178: www gives some stage pictures their file name as alt text
// ("Stagemodul-Test-Image_1920x1080__02.jpg" on M7 Auction and DB1 Ventures): a screen reader
// reads out the file name. A file name says nothing about the picture: the alt is empty, as for
// a decorative picture. Every other alt stays as www writes it.
test('altText: a file name is no alt text', () => {
  assert.equal(altText('Stagemodul-Test-Image_1920x1080__02.jpg'), '');
  assert.equal(altText(' IMG_4711.JPEG '), '');
  assert.equal(altText('logo.svg'), '');
  assert.equal(altText('chart.png'), '');
  assert.equal(altText('image.webp'), '');
  assert.equal(altText('frame.gif'), '');
});

test('altText: words stay, also with a dot or an extension word inside', () => {
  assert.equal(altText('M7 product family'), 'M7 product family');
  assert.equal(altText('Deutsche Börse Group'), 'Deutsche Börse Group');
  assert.equal(altText('Annual report 2021'), 'Annual report 2021');
  assert.equal(altText('The new jpg format explained'), 'The new jpg format explained');
  assert.equal(altText('Prof. Dr. Nadine Brandl'), 'Prof. Dr. Nadine Brandl');
});

test('altText: no alt is an empty alt', () => {
  assert.equal(altText(null), '');
  assert.equal(altText(undefined), '');
  assert.equal(altText(''), '');
});

// order 194: www gives pictures in running text the placeholder alt "This is an embedded image"
// (German pages: "Dies ist ein eingebettetes Bild"); 57 group documents carried it. A placeholder
// says nothing about the picture: it is no alt, as a file name.
test('altText: www\'s placeholder alt, English or German, is no alt', () => {
  assert.equal(altText('This is an embedded image'), '');
  assert.equal(altText(' this is an embedded image '), '');
  assert.equal(altText('Dies ist ein eingebettetes Bild'), '');
  assert.equal(altText('This is an embedded image of the trading floor'), 'This is an embedded image of the trading floor');
});
