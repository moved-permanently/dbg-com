import { test } from 'node:test';
import assert from 'node:assert/strict';
import { albumBands } from '../blocks/teaser-grid/bands.js';

// order 143: www's media library (Mediathek: 14 albums) draws its albums as bands, white and light
// grey by turns from the first, 10 px apart and close together; the page reads as one list. Each
// album is two sections here: its header (h2 + "Alle anzeigen") and the section with its block.
// albumBands gets one kind per section ('album' for a section holding an album block, else
// 'other') and answers per album section its band, whether an album comes right before it (its
// header then sits close under that album) and whether one comes right after it.
const A = 'album';
const O = 'other';

test('albumBands: albums in a row take white and grey by turns, from white', () => {
  const b = albumBands([O, O, O, A, O, A, O, A, O]);
  assert.deepEqual(b.map((x) => x && x.band), [null, null, null, 'white', null, 'grey', null, 'white', null]);
});

test('albumBands: an album right after another (only its header between) follows it', () => {
  const b = albumBands([O, O, A, O, A, O, A]);
  const pairs = b.filter(Boolean).map((x) => [x.follows, x.followed]);
  assert.deepEqual(pairs, [[false, true], [true, true], [true, false]]);
});

test('albumBands: a single album (Audio) is white, alone, as before', () => {
  const b = albumBands([O, O, O, A, O]);
  assert.deepEqual(b[3], { band: 'white', follows: false, followed: false });
});

test('albumBands: other content between albums starts a new list, white again', () => {
  const b = albumBands([O, A, O, A, O, O, O, A, O, A]);
  assert.deepEqual(b.filter(Boolean).map((x) => x.band), ['white', 'grey', 'white', 'grey']);
  assert.deepEqual(b.filter(Boolean).map((x) => x.follows), [false, true, false, true]);
});

test('albumBands: an album without a header section before it, or no input', () => {
  assert.deepEqual(albumBands([A]), [{ band: 'white', follows: false, followed: false }]);
  assert.deepEqual(albumBands([A, A]).map((x) => x.follows), [false, false]);
  assert.deepEqual(albumBands(), []);
});
