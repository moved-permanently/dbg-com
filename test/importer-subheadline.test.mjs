import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subheadlineStyle } from '../tools/importer/lib/subheadline.js';

// order 146: www's headline containers further down a page carry only a subheadline
// (h2.subheadline, no h1: "Your stage for capital markets communication" on the four strategic
// event format pages, DE and EN). www draws it roman 24/28 (18/24 on phones) like the subheadline
// under the page title; the importer gives its section the style "subheadline" so it is not drawn
// as a bold 30/40 h2. The container with the page title keeps its h1 + h2 as before (no style).
test('subheadlineStyle: a headline container with a subheadline and no title', () => {
  assert.equal(subheadlineStyle({ title: '', sub: 'Your stage for capital markets communication' }), 'subheadline');
  assert.equal(subheadlineStyle({ sub: 'Ihre Bühne für Kapitalmarktkommunikation' }), 'subheadline');
});

test('subheadlineStyle: the page title container, or no subheadline: no style', () => {
  assert.equal(subheadlineStyle({ title: 'Deutsche Börse Strategic Event Formats', sub: 'Showcase your equity story' }), '');
  assert.equal(subheadlineStyle({ title: 'Annual Report Archive', sub: '' }), '');
  assert.equal(subheadlineStyle({ title: '', sub: '  ' }), '');
  assert.equal(subheadlineStyle(), '');
});
