import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleTag } from '../tools/importer/lib/card-title.js';

// order 131: a www tile without a link keeps its title as a heading, so the cards block draws it as
// the card's title (bold 32/30 blue on tiles): the magazine tiles (Careers key figures) did so, the
// var3 tiles now too (Inklusion & Chancengleichheit: ">17.000" was plain 17/24 text)
test('titleTag: a heading when the tile has no link, a paragraph for the link', () => {
  assert.equal(titleTag(false), 'h3');
  assert.equal(titleTag(true), 'p');
  assert.equal(titleTag(undefined), 'h3');
});
