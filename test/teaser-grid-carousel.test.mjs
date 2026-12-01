import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perView, pageCount, pageAt } from '../blocks/teaser-grid/carousel.js';

test('perView: three cards from 769 px, one below (www media library)', () => {
  assert.equal(perView(1280), 3);
  assert.equal(perView(769), 3);
  assert.equal(perView(768), 1);
  assert.equal(perView(390), 1);
});

test('pageCount: pages of a carousel; one page when the cards fit (no controls then)', () => {
  assert.equal(pageCount(7, 3), 3);
  assert.equal(pageCount(6, 3), 2);
  assert.equal(pageCount(3, 3), 1);
  assert.equal(pageCount(1, 3), 1);
  assert.equal(pageCount(7, 1), 7);
  assert.equal(pageCount(0, 3), 1);
});

test('pageAt: the page a scroll position shows; the last page when scrolled to the end', () => {
  assert.equal(pageAt(0, 1200, 3600, 3), 0);
  assert.equal(pageAt(1210, 1200, 3600, 3), 1);
  assert.equal(pageAt(1790, 1200, 3600, 3), 1);
  // the last page of 7 cards shows one card: the strip cannot scroll a full page, it ends earlier
  assert.equal(pageAt(2010, 1200, 3210, 3), 2);
  assert.equal(pageAt(5000, 1200, 3600, 3), 2);
  assert.equal(pageAt(0, 0, 0, 1), 0);
});
