import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleBreak } from '../tools/importer/lib/title-break.js';

// order 182: a heading right under the page title is the subheadline (roman 24/28 on www, our
// h1 + h2). When www's title has no subheadline and its text starts with a label instead
// (p.p--heading-2, bold 30/40 at 1280 and 28/32 at 390: Time Services, Adressen, Reports), the
// label became our h1 + h2 and was drawn as a 24 px subheadline. The text then starts in a section
// of its own, so the label is an ordinary heading there, as on the 34 pages whose label already
// opens its own section. The legal pages draw that label themselves (template legal, order 152).
test('titleBreak: a label first in the text of a title without subheadline gets its own section', () => {
  assert.equal(titleBreak({ title: 'Time-Services', sub: '', firstHeading: true }), true);
  assert.equal(titleBreak({ title: 'Adressen', firstHeading: true }), true);
});

test('titleBreak: a real subheadline, a text that starts with a paragraph, or no title: no break', () => {
  assert.equal(titleBreak({ title: 'Anleihen', sub: 'Bond, ISIN DE000A2LQJ75', firstHeading: true }), false);
  assert.equal(titleBreak({ title: 'Strategie', sub: '', firstHeading: false }), false);
  assert.equal(titleBreak({ title: '', sub: '', firstHeading: true }), false);
  assert.equal(titleBreak({}), false);
});

test('titleBreak: the legal pages keep their label under the title', () => {
  assert.equal(titleBreak({ title: 'Impressum', firstHeading: true, legal: true }), false);
});
