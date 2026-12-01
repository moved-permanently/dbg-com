import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableTone } from '../tools/importer/parsers/eurex-utils.js';

// rows of [class attribute, has text] per cell, as www's rich-text tables carry them
const cell = (cls, text = true) => ({ cls, text });

test('tableTone: a navy header row (eurexTableBlue: Order types, Market making incentives)', () => {
  assert.deepEqual(tableTone([
    [cell('eurexTableBlue eurexCellTextWhite table-width-025'), cell('eurexTableBlue eurexCellTextWhite')],
    [cell('table-width-025'), cell('')],
  ]), ['head-navy']);
});

test('tableTone: a green header over grey cells, empty spacer columns left white (LTIR strategies)', () => {
  assert.deepEqual(tableTone([
    [cell('eurexTableGreen table-col-perc-30'), cell('table-col-perc-3', false), cell('eurexTableGreen')],
    [cell('eurexTableGrey'), cell('', false), cell('eurexTableGrey')],
  ]), ['head-green', 'cells-grey']);
});

test('tableTone: grey product rows under a plain header (FTSE products)', () => {
  assert.deepEqual(tableTone([
    [cell(''), cell('')],
    [cell('eurexTableGrey table-col-perc-36'), cell('eurexTableGrey')],
    [cell('eurexTableGrey'), cell('eurexTableGrey')],
  ]), ['cells-grey']);
});

test('tableTone: a plain table, or a header only partly coloured, gets no tone', () => {
  assert.deepEqual(tableTone([[cell('a'), cell('b')], [cell(''), cell('')]]), []);
  assert.deepEqual(tableTone([[cell('eurexTableBlue'), cell('')], [cell(''), cell('')]]), []);
  assert.deepEqual(tableTone([]), []);
});
