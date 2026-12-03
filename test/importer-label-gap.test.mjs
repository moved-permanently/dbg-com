import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineBeforeLabel } from '../tools/importer/lib/table-spacing.js';

// order 159: on www an empty paragraph component between text and a label (p--heading-2) draws
// one empty line (23 px) above the label's margin: the board CVs' "Aktuelle Position" stands 70 px
// under the text on www, 25 on ours; Kredit-Ratings and Corporate Governance were 2-3 % short for
// it. A table before the empty component has its own space (variant spaced, order 131).

test('lineBeforeLabel: text, an empty component, a label keeps one empty line', () => {
  assert.equal(lineBeforeLabel({ prev: 'content', empty: true, nextLabel: true }), true);
});

test('lineBeforeLabel: no line after a table, before text, for a non-empty component or at the start', () => {
  assert.equal(lineBeforeLabel({
    prev: 'content', prevTable: true, empty: true, nextLabel: true,
  }), false);
  assert.equal(lineBeforeLabel({ prev: 'content', empty: true, nextLabel: false }), false);
  assert.equal(lineBeforeLabel({ prev: 'content', empty: false, nextLabel: true }), false);
  assert.equal(lineBeforeLabel({ prev: 'none', empty: true, nextLabel: true }), false);
  assert.equal(lineBeforeLabel({ prev: 'empty', empty: true, nextLabel: true }), false);
  assert.equal(lineBeforeLabel(null), false);
});
