import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankRowLine } from '../tools/importer/lib/cell-lines.js';

// order 159: a row of www table cells that are all blank but draw a line (the board CVs'
// hidden-headline row: one no-break space per cell) keeps that line; in a row with content the
// blank cells change nothing on screen and stay empty (company history, locations)

test('blankRowLine: every cell draws only a line', () => {
  assert.equal(blankRowLine(['&nbsp;', '&nbsp;']), true);
  assert.equal(blankRowLine(['<p>&nbsp;</p>', '<br>']), true);
  assert.equal(blankRowLine(['&nbsp;']), true);
});

test('blankRowLine: a row with content, a really empty cell or no cells', () => {
  assert.equal(blankRowLine(['2015–2018', '&nbsp;']), false);
  assert.equal(blankRowLine(['&nbsp;', '']), false);
  assert.equal(blankRowLine(['', '']), false);
  assert.equal(blankRowLine([]), false);
  assert.equal(blankRowLine(null), false);
});
