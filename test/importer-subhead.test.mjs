import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allBold, needsStrong } from '../tools/importer/lib/subhead.js';

// order 127: www's p--heading-3 is a bold 17/24 grey paragraph (16/22 on phones); our document
// keeps it a paragraph and makes it bold (<p><strong>), unless www's markup already is all bold
test('allBold: the bold parts make up the whole text (whitespace collapsed)', () => {
  assert.equal(allBold('Our address', ['Our address']), true);
  assert.equal(allBold('  Our\n address ', ['Our', 'address']), true);
  assert.equal(allBold('Headquarter: Frankfurt', ['Headquarter:']), false);
  assert.equal(allBold('Our address', []), false);
  assert.equal(allBold('', []), false);
  assert.equal(allBold(undefined, undefined), false);
});

test('needsStrong: a p--heading-3 paragraph that is not bold yet', () => {
  assert.equal(needsStrong({ className: 'p--heading-3', text: 'Our address', boldTexts: [] }), true);
  assert.equal(needsStrong({ className: 'foo p--heading-3 bar', text: 'Anfahrt', boldTexts: ['An'] }), true);
  assert.equal(needsStrong({ className: 'p--heading-3', text: 'Our address', boldTexts: ['Our address'] }), false);
  assert.equal(needsStrong({ className: 'p--heading-2', text: 'Label', boldTexts: [] }), false);
  assert.equal(needsStrong({ className: 'p--heading-30', text: 'x', boldTexts: [] }), false);
  assert.equal(needsStrong({ className: 'p--heading-3', text: '  ', boldTexts: [] }), false);
  assert.equal(needsStrong({}), false);
  assert.equal(needsStrong(undefined), false);
});

// a paragraph that is only a link stays a plain link: Edge Delivery turns a paragraph whose only
// content is a bold link into a button (DAX explainer: "DAX Equity Index Methodology Guide")
test('needsStrong: not for a p--heading-3 that is only a link', () => {
  assert.equal(needsStrong({
    className: 'p--heading-3', text: 'DAX Equity Index Methodology Guide', boldTexts: [], linkOnly: true,
  }), false);
  assert.equal(needsStrong({
    className: 'p--heading-3', text: 'Announcements at stoxx.com', boldTexts: [], linkOnly: false,
  }), true);
});
