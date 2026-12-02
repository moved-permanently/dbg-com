import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineOnlyCell } from '../tools/importer/lib/cell-lines.js';

// order 159: the board CVs' tables (table-hide-headline) start with a row of cells holding only a
// no-break space; the browser draws one empty line there (the row is 63 px on www at 1280: 20 px
// padding, a 23 px line, 20 px), the import made the cells empty (40 px). A cell that is blank but
// draws a line keeps one empty line; a really empty cell (Group websites, Media contacts) stays empty.

test('lineOnlyCell: a cell of only a no-break space or one break draws one empty line', () => {
  assert.equal(lineOnlyCell('&nbsp;'), true);
  assert.equal(lineOnlyCell(' '), true);
  assert.equal(lineOnlyCell(' &nbsp; '), true);
  assert.equal(lineOnlyCell('<p>&nbsp;</p>'), true);
  assert.equal(lineOnlyCell('<br>'), true);
  assert.equal(lineOnlyCell('<p><br></p>'), true);
});

test('lineOnlyCell: empty cells, whitespace and cells with content draw no extra line', () => {
  assert.equal(lineOnlyCell(''), false);
  assert.equal(lineOnlyCell('   \n  '), false);
  assert.equal(lineOnlyCell('<p></p>'), false);
  assert.equal(lineOnlyCell('seit 11/2018'), false);
  assert.equal(lineOnlyCell('<p>2015–2018</p>'), false);
  assert.equal(lineOnlyCell('&nbsp;<img src="x.jpg">'), false);
  assert.equal(lineOnlyCell('<br><br>'), false, 'two breaks are two lines: not this rule');
  assert.equal(lineOnlyCell(null), false);
});
