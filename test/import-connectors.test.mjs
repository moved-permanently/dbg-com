/* order 161: the Import Center connectors: CSV (',' and ';', quotes, CRLF and LF, UTF-8 with or without BOM, Windows-1252 detected), ZIP of CSV files, the connector registry (csv, xls, zip-csv, pdf-as-is), the file-name rule HHMMSS_<plan>_<name>.<ext>, and the column mapping. Every row here is invented ("Testdaten"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { decodeBytes, detectDelimiter, csvRecords, readCsv } from '../tools/workers/dbg-edge/src/import/csv.js';
import { unzip, ZIP_LIMITS } from '../tools/workers/dbg-edge/src/import/zip.js';
import {
  CONNECTORS, connectorNames, runConnector, registerConnector,
} from '../tools/workers/dbg-edge/src/import/connectors.js';
import { fileNameParts } from '../tools/workers/dbg-edge/src/import/file-name.js';
import { parseMapping, applyMapping } from '../tools/workers/dbg-edge/src/import/mapping.js';

const enc = new TextEncoder();
const utf8 = (s) => enc.encode(s);
const bom = (s) => new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode(s)]);
/** Windows-1252 bytes of a string (the test's own small table: Latin-1 plus €) */
const cp1252 = (s) => new Uint8Array([...s].map((ch) => (ch === '€' ? 0x80 : ch.charCodeAt(0))));
const TEXT = 'NAME;PREIS;BÖRSE\r\nTestdaten Müller® AG;1,50 €;Frankfurt\r\nTestdaten Größe;2;Zürich\r\n';

test('decodeBytes: UTF-8 with BOM, UTF-8 without, Windows-1252 when the bytes are no valid UTF-8; ® and umlauts in both', () => {
  assert.deepEqual(decodeBytes(bom(TEXT)), { text: TEXT, encoding: 'utf-8-bom' });
  assert.deepEqual(decodeBytes(utf8(TEXT)), { text: TEXT, encoding: 'utf-8' });
  assert.deepEqual(decodeBytes(cp1252(TEXT)), { text: TEXT, encoding: 'windows-1252' });
  assert.deepEqual(decodeBytes(utf8('A;B\n1;2\n')), { text: 'A;B\n1;2\n', encoding: 'utf-8' }, 'plain ASCII is UTF-8');
  assert.equal(decodeBytes(new Uint8Array([0x93, 0x54, 0x94])).text, '\u201cT\u201d', 'the 0x80-0x9F range of 1252 (curly quotes)');
});

test('detectDelimiter: the separator of the header line outside quotes (; , or tab)', () => {
  assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(detectDelimiter('"a;x",b,c\n'), ',', 'a ; inside quotes does not count');
  assert.equal(detectDelimiter('a\tb\n'), '\t');
  assert.equal(detectDelimiter('single\n1\n'), ',', 'one column: , as default');
});

test('csvRecords: quoted fields with "" and the separator or a line break inside, CRLF and LF, no empty last record', () => {
  assert.deepEqual(csvRecords('a;b\r\n"x;y";"say ""hi"""\r\n"two\r\nlines";3\r\n', ';'), [['a', 'b'], ['x;y', 'say "hi"'], ['two\r\nlines', '3']]);
  assert.deepEqual(csvRecords('a,b\n1,2\n\n', ','), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(csvRecords('a,b\n1,', ','), [['a', 'b'], ['1', '']], 'an empty last field');
});

test('readCsv: header and records as objects; encoding and separator reported; a row with the wrong field count refuses the file', () => {
  const r = readCsv(cp1252(TEXT));
  assert.deepEqual([r.encoding, r.delimiter, r.header], ['windows-1252', ';', ['NAME', 'PREIS', 'BÖRSE']]);
  assert.deepEqual(r.records[0], { NAME: 'Testdaten Müller® AG', PREIS: '1,50 €', 'BÖRSE': 'Frankfurt' });
  assert.equal(readCsv(utf8('a,b\n1,2\n')).records.length, 1);
  assert.throws(() => readCsv(utf8('a;b\n1;2\n3\n')), (e) => e.status === 400 && /line 3: 1 fields, the header has 2/.test(e.message));
  assert.throws(() => readCsv(utf8('')), (e) => e.status === 400 && /empty/.test(e.message));
  const spaced = readCsv(utf8('PRODUCT_ID;BLOCK _TRADE_MINIMUM_SIZE\nTDX1;10\n'));
  assert.deepEqual(spaced.header, ['PRODUCT_ID', 'BLOCK _TRADE_MINIMUM_SIZE'], 'a header is kept as written');
});

/** an invented ZIP: stored or deflated entries, with their CRC-32 */
function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  files.forEach(({ name, text, method = 8 }) => {
    const data = Buffer.from(text, 'utf8');
    const body = method === 8 ? deflateRawSync(data) : data;
    const n = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(method, 8); local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(20, 6); head.writeUInt16LE(0x800, 8);
    head.writeUInt16LE(method, 10); head.writeUInt32LE(crc32(data), 16); head.writeUInt32LE(body.length, 20);
    head.writeUInt32LE(data.length, 24); head.writeUInt16LE(n.length, 28); head.writeUInt32LE(offset, 42);
    parts.push(local, n, body);
    central.push(head, n);
    offset += 30 + n.length + body.length;
  });
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}

test('unzip: stored and deflated entries, names, CRC checked; folders skipped; a damaged ZIP is refused', async () => {
  const files = await unzip(zip([{ name: 'a.csv', text: 'x;y\n1;2\n' }, { name: 'dir/b.csv', text: 'Testdaten', method: 0 }, { name: 'dir/', text: '', method: 0 }]));
  assert.deepEqual(files.map((f) => [f.name, new TextDecoder().decode(f.bytes)]), [['a.csv', 'x;y\n1;2\n'], ['dir/b.csv', 'Testdaten']]);
  const bad = zip([{ name: 'a.csv', text: 'x;y\n1;2\n', method: 0 }]);
  bad[36] ^= 0xff; // a byte of the data (30-byte header, 5-byte name): the CRC no longer fits
  await assert.rejects(unzip(bad), (e) => e.status === 400 && /CRC/.test(e.message));
  await assert.rejects(unzip(utf8('no zip at all')), (e) => e.status === 400 && /not a ZIP/.test(e.message));
  assert.ok(ZIP_LIMITS.files >= 50 && ZIP_LIMITS.bytes >= 20e6);
});

test('the registry: csv and zip-csv work; xls and pdf-as-is are registered names (order 162) that refuse for now; another connector can register', async () => {
  assert.deepEqual(connectorNames(), ['csv', 'xls', 'zip-csv', 'pdf-as-is']);
  assert.equal(CONNECTORS.xls.ready, false);
  assert.equal(CONNECTORS['pdf-as-is'].ready, false);
  await assert.rejects(runConnector('xls', { name: 'x.xls', bytes: new Uint8Array(4) }), (e) => e.status === 501 && /not built yet/.test(e.message));
  await assert.rejects(runConnector('nope', { name: 'x', bytes: new Uint8Array() }), (e) => e.status === 400 && /unknown connector/.test(e.message));
  const csv = await runConnector('csv', { name: '072122_9001_testdaten.csv', bytes: bom('A,B\n1,2\n') });
  assert.deepEqual(csv.files.map((f) => [f.name, f.encoding, f.records.length]), [['072122_9001_testdaten.csv', 'utf-8-bom', 1]]);
  const both = await runConnector('zip-csv', { name: 'x.zip', bytes: zip([{ name: 'a.csv', text: 'A;B\n1;2\n' }, { name: 'b.csv', text: 'A;B\n3;4\n5;6\n' }]) });
  assert.deepEqual(both.files.map((f) => [f.name, f.records.length]), [['a.csv', 1], ['b.csv', 2]]);
  await assert.rejects(runConnector('zip-csv', { name: 'x.zip', bytes: zip([{ name: 'a.csv', text: 'A;B\n1;2\n' }, { name: 'b.csv', text: 'A;B\n3\n' }]) }), (e) => e.status === 400 && /b\.csv: line 2/.test(e.message), 'one refused file refuses the ZIP');
  await assert.rejects(runConnector('zip-csv', { name: 'x.zip', bytes: zip([{ name: 'a.txt', text: 'x' }]) }), (e) => e.status === 400 && /no CSV/.test(e.message));
  registerConnector('testdaten-upper', { ready: true, accepts: ['.txt'], read: async ({ bytes }) => ({ files: [{ name: 'u', records: [{ T: new TextDecoder().decode(bytes).toUpperCase() }] }] }) });
  assert.deepEqual((await runConnector('testdaten-upper', { name: 'u.txt', bytes: utf8('ab') })).files[0].records, [{ T: 'AB' }]);
  assert.throws(() => registerConnector('csv', { ready: true, read: async () => ({}) }), /already registered/);
});

test('fileNameParts: HHMMSS_<plan number>_<name>.<ext>; a suspension file adds _<yymmdd>_<n>; anything else is null', () => {
  assert.deepEqual(fileNameParts('072122_367_iproduct.csv'), {
    time: '07:21:22', number: 367, name: 'iproduct', ext: 'csv', date: null, seq: null,
  });
  assert.deepEqual(fileNameParts('071536_250_ip_vendorlist.csv'), {
    time: '07:15:36', number: 250, name: 'ip_vendorlist', ext: 'csv', date: null, seq: null,
  });
  assert.deepEqual(fileNameParts('193730_394_Web_Sus_Announcement_260917_12.xls'), {
    time: '19:37:30', number: 394, name: 'Web_Sus_Announcement', ext: 'xls', date: '2026-09-17', seq: 12,
  });
  ['iproduct.csv', '072122_iproduct.csv', '256100_367_x.csv', '072122_367_.csv', '072122_367_x', 'C:\\x\\072122_367_x.csv'].forEach((n) => assert.equal(fileNameParts(n), null, n));
  assert.equal(fileNameParts('072122_367_x.CSV').ext, 'csv');
});

test('parseMapping and applyMapping: "COLUMN=field; …" from the plan row; a missing column or an empty required field refuses the file, naming it', () => {
  const m = parseMapping('PRODUCT_ID=symbol; PRODUCT_ISIN = isin;PRODUCT_NAME=name');
  assert.deepEqual(m, [{ from: 'PRODUCT_ID', to: 'symbol' }, { from: 'PRODUCT_ISIN', to: 'isin' }, { from: 'PRODUCT_NAME', to: 'name' }]);
  assert.deepEqual(parseMapping(''), []);
  assert.throws(() => parseMapping('PRODUCT_ID'), /COLUMN=field/);
  const file = { name: 'p.csv', header: ['PRODUCT_ID', 'PRODUCT_ISIN', 'PRODUCT_NAME'], records: [{ PRODUCT_ID: 'TDX1', PRODUCT_ISIN: 'DE000TEST001', PRODUCT_NAME: 'Testdaten Future' }] };
  assert.deepEqual(applyMapping(file, m, { required: ['symbol'] }), [{ symbol: 'TDX1', isin: 'DE000TEST001', name: 'Testdaten Future' }]);
  assert.throws(() => applyMapping({ ...file, header: ['PRODUCT_ID'] }, m), (e) => e.status === 400 && /p\.csv has no column PRODUCT_ISIN/.test(e.message));
  assert.throws(() => applyMapping({ ...file, records: [{ PRODUCT_ID: '', PRODUCT_ISIN: 'x', PRODUCT_NAME: 'y' }] }, m, { required: ['symbol'] }), (e) => e.status === 400 && /p\.csv row 2: symbol \(PRODUCT_ID\) is empty/.test(e.message));
});
