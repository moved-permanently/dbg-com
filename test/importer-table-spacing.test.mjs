import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableSpaced, componentKind } from '../tools/importer/lib/table-spacing.js';

// order 131: on www a table is a component of its own; the next text component stands 60 px below
// it (the group style draws that gap). Only an empty paragraph component after the table adds a
// line: variant spaced (Kredit-Ratings, Stammdaten). The importer set spaced on every
// table-styling-1 table, which gave 101 px where www has 60 (Impressum, Analysten)
test('componentKind: what a www component holds', () => {
  assert.equal(componentKind(null), 'none');
  assert.equal(componentKind({ text: '', media: false }), 'empty');
  assert.equal(componentKind({ text: '   ', media: false }), 'empty');
  assert.equal(componentKind({ text: '', media: true }), 'content');
  assert.equal(componentKind({ text: '* Zum 31. Dezember', media: false }), 'content');
});

test('tableSpaced: a table outside accordions that an empty paragraph component follows', () => {
  assert.equal(tableSpaced({ next: 'empty' }), true);
  assert.equal(tableSpaced({ next: 'content' }), false);
  assert.equal(tableSpaced({ next: 'none' }), false);
  assert.equal(tableSpaced({ next: 'empty', inAccordion: true }), false);
  // www's tables without a headline row keep their variant inside accordion items; outside they
  // follow the rule (Analysten: www 60 px to its footnote, as any table)
  assert.equal(tableSpaced({ next: 'none', hideHeadline: true, inAccordion: true }), true);
  assert.equal(tableSpaced({ next: 'content', hideHeadline: true }), false);
  assert.equal(tableSpaced({ next: 'empty', hideHeadline: true }), true);
  assert.equal(tableSpaced({}), false);
  assert.equal(tableSpaced(undefined), false);
});
