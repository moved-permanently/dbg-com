import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankLine, endsWithBreak } from '../tools/importer/lib/cell-lines.js';

// order 140: www keeps empty lines inside table cells (More Logins: "...in the Member
// Section:<br>&nbsp;" and an empty <p class="p--heading-3"><br></p> after the list); the import
// dropped both, so the cell was two lines short (208 px vs 250); they stay as empty paragraphs
test('blankLine: a cell paragraph that shows only an empty line', () => {
  assert.equal(blankLine({ text: '', media: false }), true);
  assert.equal(blankLine({ text: '  ', media: false }), true);
  assert.equal(blankLine({ text: 'Member Section', media: false }), false);
  assert.equal(blankLine({ text: '', media: true }), false);
  assert.equal(blankLine(undefined), false);
});

test('endsWithBreak: a paragraph whose last line is empty: a break, then a no-break space', () => {
  assert.equal(endsWithBreak('Members can use the <a href="#">Member Section</a>:<br>&nbsp;'), true);
  assert.equal(endsWithBreak('text<br>\u00a0'), true);
  assert.equal(endsWithBreak('text<br/> &nbsp; '), true);
  // a break at the very end of a paragraph draws no line (company history, media contacts)
  assert.equal(endsWithBreak('text<br> '), false);
  assert.equal(endsWithBreak('text<br>'), false);
  assert.equal(endsWithBreak('line one<br>line two'), false);
  assert.equal(endsWithBreak('plain'), false);
  assert.equal(endsWithBreak(''), false);
  assert.equal(endsWithBreak(undefined), false);
});
