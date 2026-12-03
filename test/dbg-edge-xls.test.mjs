import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
  readWorkbook, rkValue, sheetTable,
} from '../tools/workers/dbg-edge/src/import/xls.js';

// order 162: the Import Center's xls connector reads old Excel (BIFF8 in an OLE2 compound file,
// as DBG's suspension file <time>_394_Web_Sus_Announcement_<yymmdd>_<n>.xls) and .xlsx with one
// small reader of its own. The test files were written by an independent writer (SheetJS 0.18.5)
// with invented rows (Testdaten): test/fixtures/import/.
const fx = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/import/${name}`, import.meta.url)));
const SRC = new URL('../tools/workers/dbg-edge/src/import/xls.js', import.meta.url);

test('readWorkbook: old Excel, the workbook in the mini stream; every sheet with its rows', async () => {
  const wb = await readWorkbook(fx('sus-testdaten.xls'));
  assert.equal(wb.format, 'xls');
  assert.deepEqual(wb.sheets.map((s) => s.name), ['Info', 'Meta data']);
  const meta = wb.sheets[1].rows;
  assert.deepEqual(meta[0], ['Nr.', 'ISIN', 'Name', 'Marktsegment', 'Wertpapierart', 'Antragstyp']);
  assert.deepEqual(meta[1], [1, 'XT000TEST016', 'TESTDATEN ALPHA AG                    ', 'Freiverkehr', 'Aktie', 'Aussetzung']);
  assert.equal(meta[3][2], 'Testdaten Gamma Größe Ü ');
  assert.equal(meta.length, 4);
});

test('readWorkbook: .xlsx gives the same rows', async () => {
  const a = await readWorkbook(fx('sus-testdaten.xls'));
  const b = await readWorkbook(fx('sus-testdaten.xlsx'));
  assert.equal(b.format, 'xlsx');
  assert.deepEqual(b.sheets, a.sheets);
});

test('readWorkbook: a large workbook (regular sectors, strings continued across records)', async () => {
  const wb = await readWorkbook(fx('sus-long.xls'));
  const { rows } = wb.sheets[0];
  assert.equal(rows.length, 401);
  assert.equal(rows[400][0], 400);
  assert.equal(rows[400][2], `Testdaten Langer Name Nummer 399 ${'x'.repeat(30)}`);
  assert.ok(rows.every((r, i) => i === 0 || /^XT\d{9}\d$/.test(r[1])));
});

test('readWorkbook: anything else is refused as no Excel file', async () => {
  await assert.rejects(readWorkbook(new TextEncoder().encode('Nr.;ISIN\n1;XT000TEST016')), /no Excel file \(xls or xlsx\)/);
  await assert.rejects(readWorkbook(fx('sus-testdaten.xls').slice(0, 700)), /damaged/);
});

test('rkValue: the compact numbers of RK records (integer or float, divided by 100)', () => {
  assert.equal(rkValue(0x00000006), 1); // integer 1
  assert.equal(rkValue((1234 << 2) | 0x03), 12.34); // integer 1234 / 100
  assert.equal(rkValue(0x3FF00000), 1); // float 1.0, upper 30 bits
  assert.equal(rkValue(0x3FF00001), 0.01); // float 1.0 / 100
  assert.equal(rkValue((-5 << 2) | 0x02), -5);
});

test('sheetTable: the first non-empty row is the header, empty rows end nothing', async () => {
  const wb = await readWorkbook(fx('sus-testdaten.xls'));
  const t = sheetTable(wb.sheets[1]);
  assert.deepEqual(t.header, ['Nr.', 'ISIN', 'Name', 'Marktsegment', 'Wertpapierart', 'Antragstyp']);
  assert.equal(t.records.length, 3);
  assert.equal(t.records[0]['Nr.'], '1');
  assert.equal(t.records[1].Name, '  TESTDATEN BETA SE  ');
  const gaps = sheetTable({ name: 'x', rows: [[], ['A', 'B'], [1, ''], [], [2, 'y']] });
  assert.deepEqual(gaps.records, [{ A: '1', B: '' }, { A: '2', B: 'y' }]);
});

test('the reader stays small: under 12 KB of source, loaded only when a plan reads Excel', () => {
  assert.ok(statSync(SRC).size < 12 * 1024, `xls.js is ${statSync(SRC).size} bytes`);
});
