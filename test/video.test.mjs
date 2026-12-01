import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posterSource } from '../blocks/video/video-core.js';

/* the <source> elements of an authored picture, as Edge Delivery renders them */
const SOURCES = [
  { type: 'image/webp', media: '(min-width: 600px)', srcset: './media_1.jpg?width=2000&format=webply' },
  { type: 'image/webp', media: '', srcset: './media_1.jpg?width=750&format=webply' },
  { type: 'image/jpeg', media: '(min-width: 600px)', srcset: './media_1.jpg?width=2000&format=jpg' },
];
const FALLBACK = './media_1.jpg?width=750&format=jpg';

test('the poster is the jpeg source whose media query matches', () => {
  const wide = (q) => q === '(min-width: 600px)';
  assert.equal(posterSource(SOURCES, FALLBACK, wide), './media_1.jpg?width=2000&format=jpg');
});

test('without a matching jpeg source the poster is the img src', () => {
  assert.equal(posterSource(SOURCES, FALLBACK, () => false), FALLBACK);
  assert.equal(posterSource([], FALLBACK, () => true), FALLBACK);
});

test('a source without a media query matches any width', () => {
  const sources = [{ type: 'image/jpeg', media: '', srcset: './a.jpg?width=1200 1200w' }];
  assert.equal(posterSource(sources, FALLBACK, () => false), './a.jpg?width=1200');
});
