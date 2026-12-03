import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionLines } from '../tools/importer/lib/picture-caption.js';

// order 166: www writes a caption and its copyright under a floated picture
// (.pictureCaption-block in the picture box: Börsengeschichte, the Clearstream explainers, Bildung,
// Volontariat); the import dropped them. They go into the lightbox cell under the picture, one
// line each, as www shows them.
test('captionLines: one line per caption part, spaces tidied, empty parts left out', () => {
  assert.deepEqual(captionLines(['Testdaten-Messe auf dem Platz ', '  Copyright:  Testdaten Museum ']), ['Testdaten-Messe auf dem Platz', 'Copyright: Testdaten Museum']);
  assert.deepEqual(captionLines(['', '   ', 'Copyright: Testdaten AG']), ['Copyright: Testdaten AG']);
  assert.deepEqual(captionLines(['Zeile eins\nZeile zwei']), ['Zeile eins Zeile zwei']);
  assert.deepEqual(captionLines(null), []);
});
