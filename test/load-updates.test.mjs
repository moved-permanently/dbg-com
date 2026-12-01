import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  testRows, updated, updateCsv, withBadCheckDigit, stats,
} from '../tools/load/updates.mjs';
import { parseInstruments, validIsin } from '../tools/workers/dbg-edge/src/import/instruments.js';

// order 60: the pure part of tools/load/instrument-updates.mjs (1,000 updates of test-data rows)

const item = (over = {}) => ({
  isin: 'QZTVXF3Q7L67', wkn: 'QZTVXF', symbol: null, name: 'Turbo Short DAX 27.800', type: 'Knock-out', issuer: 'Taunus Capital',
  underlying: 'DAX', currency: 'EUR', venue: 'Frankfurt', maturity: '2027-06-18', strike: 27800, testData: true, ...over,
});

test('testRows: only test-data rows with a QZ ISIN and a strike, each ISIN once; never a real row', () => {
  const rows = testRows([
    item(),
    item({ isin: 'DE0005810055', testData: false, name: 'DEUTSCHE BOERSE NA O.N.' }),
    item({ isin: 'DE000HC0AB12', testData: true }),
    item({ isin: 'QZAAAAAAAA11', testData: false }),
    item({ isin: 'QZBBBBBBBB22', strike: null }),
    item(),
  ]);
  assert.deepEqual(rows.map((r) => r.isin), ['QZTVXF3Q7L67']);
});

test('updated: a new strike every round (+0.25 % each), every tenth row also a maturity three months later', () => {
  assert.deepEqual(updated(item(), 1, 3), { ...item(), strike: 27869.5 });
  assert.deepEqual(updated(item(), 2, 3), { ...item(), strike: 27939 });
  assert.deepEqual(updated(item(), 1, 20), { ...item(), strike: 27869.5, maturity: '2027-09-18' });
  assert.deepEqual(updated(item({ maturity: '2027-11-30' }), 1, 0).maturity, '2028-02-29', 'end of month stays in its month');
  assert.deepEqual(updated(item({ maturity: null }), 1, 0).maturity, null, 'no maturity, none added');
});

test('updateCsv: a file the import API accepts, the fields of the row kept', () => {
  const text = updateCsv([item(), item({ isin: 'QZVGNGCXNL20', name: 'Turbo "Long", DAX' })]);
  const rows = parseInstruments(text);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    isin: 'QZTVXF3Q7L67', wkn: 'QZTVXF', name: 'Turbo Short DAX 27.800', type: 'Knock-out', issuer: 'Taunus Capital',
    underlying: 'DAX', currency: 'EUR', venue: 'Frankfurt', maturity: '2027-06-18', strike: 27800,
  });
  assert.equal(rows[1].name, 'Turbo "Long", DAX', 'quotes and commas survive');
});

test('withBadCheckDigit: the ISIN of one data line gets a wrong check digit; the file is refused naming that row', () => {
  const text = withBadCheckDigit(updateCsv([item(), item({ isin: 'QZVGNGCXNL20' }), item({ isin: 'QZAAAAAAAA11' })]), 1);
  const isin = text.split('\n')[2].split(',')[0];
  assert.equal(isin.slice(0, 11), 'QZVGNGCXNL2');
  assert.equal(validIsin(isin), false);
  assert.throws(() => parseInstruments(text), /^.*row 3: QZVGNGCXNL2\d is no valid ISIN/);
});

test('stats: median, max, min and total of the times, rounded to ms', () => {
  assert.deepEqual(stats([300, 100, 200]), {
    n: 3, median: 200, max: 300, min: 100, total: 600,
  });
  assert.deepEqual(stats([4, 1, 3, 2]), {
    n: 4, median: 2.5, max: 4, min: 1, total: 10,
  });
  assert.deepEqual(stats([]), {
    n: 0, median: null, max: null, min: null, total: 0,
  });
});
