import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableWidths } from '../tools/importer/parsers/eurex-utils.js';

test('tableWidths: www column widths (table-col-perc-N) as the w- variant (FTSE products, LTIR boxes)', () => {
  assert.equal(tableWidths([
    'eurexTableGrey table-col-perc-36 ckEditorTableResizeWidth-350px', 'table-col-perc-12', 'table-col-perc-16', 'table-col-perc-19', 'table-col-perc-14',
  ]), 'w-36-12-16-19-14');
  assert.equal(tableWidths(['eurexTableGreen table-col-perc-30', 'table-col-perc-3', 'table-col-perc-30', 'table-col-perc-4', 'table-col-perc-30']), 'w-30-3-30-4-30');
});

test('tableWidths: equal, missing or partial widths give none (the table splits evenly anyway)', () => {
  assert.equal(tableWidths(['table-col-perc-50', 'table-col-perc-50']), '');
  assert.equal(tableWidths(['table-col-perc-60', 'table-width-040']), '');
  assert.equal(tableWidths(['a', 'b']), '');
  assert.equal(tableWidths([]), '');
  assert.equal(tableWidths(['table-col-perc-100']), '');
});
