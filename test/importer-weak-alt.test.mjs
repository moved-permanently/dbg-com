import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weakAltKind } from '../tools/importer/lib/weak-alt.js';

// order 196: besides the placeholder (order 194), www gives alts that say nothing to a reader: a
// file-name-like token ("dark-blue-number" on DB1 Ventures), a single generic word ("intro"), a
// photo credit ("martinjoppen.de"), the page title or the heading right above repeated, or the
// same alt on different pictures of one page. weakAltKind names the kind, or null for an alt
// that describes its picture.
test('weakAltKind: a file-name-like token', () => {
  assert.equal(weakAltKind({ alt: 'dark-blue-number' }), 'file name');
  assert.equal(weakAltKind({ alt: 'gettyimages-886514416_ret_lr' }), 'file name');
  assert.equal(weakAltKind({ alt: 'Icon_CEPolicy' }), 'file name');
  assert.equal(weakAltKind({ alt: 'christmasgiving2024' }), 'file name');
  assert.equal(weakAltKind({ alt: 'christmas2_1280x776' }), 'file name');
  assert.equal(weakAltKind({ alt: 'road-to-ipo' }), 'file name');
});

test('weakAltKind: product names and words joined by a hyphen are no file names', () => {
  assert.equal(weakAltKind({ alt: 'D7' }), null);
  assert.equal(weakAltKind({ alt: '360T' }), null);
  assert.equal(weakAltKind({ alt: 'A7' }), null);
  assert.equal(weakAltKind({ alt: 'Post-Trading' }), null);
  assert.equal(weakAltKind({ alt: 'DAX-Indexfamilie' }), null);
  assert.equal(weakAltKind({ alt: 'Max-Ebner' }), null);
});

test('weakAltKind: a single generic word, also with a number', () => {
  ['intro', 'Image', 'picture', 'Teaser', 'header', 'banner', 'Bild', 'Foto', 'Bild5', 'image 3']
    .forEach((alt) => assert.equal(weakAltKind({ alt }), 'generic word', alt));
  assert.equal(weakAltKind({ alt: 'Tools' }), null);
});

test('weakAltKind: a photo credit', () => {
  assert.equal(weakAltKind({ alt: 'martinjoppen.de' }), 'credit');
  assert.equal(weakAltKind({ alt: '© Deutsche Börse Group / Martin Joppen' }), 'credit');
  assert.equal(weakAltKind({ alt: 'Image: Deutsche Börse / Martin Joppen' }), 'credit');
  assert.equal(weakAltKind({ alt: 'Foto: Deutsche Börse' }), 'credit');
  assert.equal(weakAltKind({ alt: 'Award-winning publication: The 2025 annual report' }), null);
});

test('weakAltKind: the page title or the heading right above repeated', () => {
  assert.equal(weakAltKind({ alt: 'Annual report 2021', title: 'Annual report 2021' }), 'page title');
  assert.equal(weakAltKind({ alt: ' cork ', h1: 'Cork' }), 'page title');
  assert.equal(weakAltKind({ alt: 'Heike Eckert', heading: 'Heike Eckert' }), 'heading');
  assert.equal(weakAltKind({ alt: 'Heike Eckert', heading: 'Christian Kromann' }), null);
});

test('weakAltKind: the same alt on a different picture of the page', () => {
  assert.equal(weakAltKind({ alt: 'SimCorp', others: ['SimCorp', 'Eurex'] }), 'repeated');
  assert.equal(weakAltKind({ alt: 'SimCorp', others: ['Eurex'] }), null);
  assert.equal(weakAltKind({ alt: '' }), null);
  assert.equal(weakAltKind({}), null);
});
