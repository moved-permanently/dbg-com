import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAccordionLayoutTable } from '../tools/importer/transformers/eurex-cleanup.js';

// order 191: the Derivatives Forum Frankfurt 2021 agenda is a one-column table, each row a time and
// a session or one collapsed accordion per parallel stream (26 in two days). A block can't sit in a
// table cell: the accordions came out as stray "Accordion" and "Section Metadata" rows, 59 and 66
// rows for www's 13 and 14, every session open. Such a table is layout: its rows' content goes in
// its place, so the accordions become accordion blocks
test('isAccordionLayoutTable: a one-column table holding accordions is layout', () => {
  assert.equal(isAccordionLayoutTable([1, 1, 1, 1], 12), true);
  assert.equal(isAccordionLayoutTable([1], 1), true);
});

test('isAccordionLayoutTable: data tables and tables without accordions stay tables', () => {
  assert.equal(isAccordionLayoutTable([1, 1, 1], 0), false);
  assert.equal(isAccordionLayoutTable([2, 2, 2], 3), false);
  assert.equal(isAccordionLayoutTable([1, 2, 1], 1), false);
  assert.equal(isAccordionLayoutTable([], 1), false);
});
