import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  csvRecords, readCsv, csvParser, windows1252Chunk, readCsvStream, CSV_KEEP_MAX,
} from '../tools/workers/dbg-edge/src/import/csv.js';
import { bytesSource } from '../tools/workers/dbg-edge/src/import/sources.js';

// order 202: a stored CSV (a dropped file, or an entry of a ZIP) is read as a stream: the bytes are
// decoded chunk by chunk (UTF-8 with or without BOM, else Windows-1252 as before) and the records
// parsed as the text comes, with the same rules and refusals as readCsv. A target that writes
// rows gets them (at most CSV_KEEP_MAX of text); the test plans' noop counts them without keeping
// them, so a file of any size stays inside the Worker's memory. Invented rows only (Testdaten).
const TEXTS = [
  'A;B\n1;2\n',
  'NAME;WERT\r\nTestdaten "Eins";1\r\n"Zwei; mit Trenner";"2"\r\n"Drei\r\nmit Umbruch";"3 ""Zoll"""\r\n',
  'a,b,c\n\n1,,3\n"",x,\n',
  'x\ty\n1\t2',
  'only\r',
  'q;"\n";"""";\n',
];

test('csvParser: chunk by chunk gives the records of csvRecords, split anywhere', () => {
  for (const text of TEXTS) {
    for (const delimiter of [';', ',', '\t']) {
      const whole = csvRecords(text, delimiter);
      for (let size = 1; size <= text.length; size += 1) {
        const p = csvParser(delimiter);
        const out = [];
        for (let i = 0; i < text.length; i += size) out.push(...p.push(text.slice(i, i + size)));
        out.push(...p.end());
        assert.deepEqual(out, whole, `${JSON.stringify(text)} in chunks of ${size}, ${JSON.stringify(delimiter)}`);
      }
    }
  }
});

test('windows1252Chunk: as Windows-1252 decodes (the 27 characters of 80-9F, Latin-1 above)', () => {
  const bytes = Uint8Array.from([0x41, 0x80, 0x84, 0x93, 0x94, 0x99, 0xae, 0xe4, 0xdf, 0x81]);
  assert.equal(windows1252Chunk(bytes), 'A€„“”™®äß�');
  const long = new Uint8Array(100000).fill(0xe4);
  assert.equal(windows1252Chunk(long), 'ä'.repeat(100000));
});

const cp1252 = (text) => Uint8Array.from([...text].map((c) => ({
  '€': 0x80, '®': 0xae, ä: 0xe4, ö: 0xf6, ü: 0xfc, Ö: 0xd6, ß: 0xdf,
}[c] ?? c.charCodeAt(0))));
const utf8 = (t) => new TextEncoder().encode(t);
const TEXT = 'NAME;PREIS;BÖRSE\r\nTestdaten Müller® AG;1,50 €;Frankfurt\r\n"Testdaten; Zwei";2;"Stuttgart\r\nOst"\r\n';
const streamed = (bytes, chunk, opts = {}) => readCsvStream(() => bytesSource('t.csv', bytes, { chunk }).stream(0, bytes.length), opts);

test('readCsvStream: the result of readCsv in every encoding, chunked anywhere (also inside a character)', async () => {
  for (const [label, bytes] of [
    ['utf-8', utf8(TEXT)],
    ['utf-8-bom', Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8(TEXT)])],
    ['windows-1252', cp1252(TEXT)],
  ]) {
    const whole = readCsv(bytes);
    for (const chunk of [1, 2, 3, 7, 64, 100000]) {
      // eslint-disable-next-line no-await-in-loop
      const r = await streamed(bytes, chunk, { keep: true });
      assert.deepEqual(
        [r.encoding, r.delimiter, r.header, r.records, r.count],
        [whole.encoding, whole.delimiter, whole.header, whole.records, whole.records.length],
        `${label} in chunks of ${chunk}`,
      );
    }
  }
});

test('readCsvStream: counting only (keep false) gives the count and no records', async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => `Testdaten ${i};${i}`).join('\n');
  const r = await streamed(utf8(`NAME;WERT\n${rows}\n`), 4096, { keep: false });
  assert.deepEqual([r.count, r.records, r.header], [5000, null, ['NAME', 'WERT']]);
});

test('readCsvStream: the same refusals as readCsv (field count, empty file); a given separator wins', async () => {
  await assert.rejects(streamed(utf8('a;b\n1;2\n3\n'), 3, { keep: false }), (e) => e.status === 400 && /line 3: 1 fields, the header has 2/.test(e.message));
  await assert.rejects(streamed(utf8('  \n'), 1), (e) => e.status === 400 && /the file is empty/.test(e.message));
  const r = await streamed(utf8('a,b;c\n1,2;3\n'), 2, { keep: true, delimiter: ';' });
  assert.deepEqual(r.header, ['a,b', 'c']);
});

test('readCsvStream: rows kept for a target stop at CSV_KEEP_MAX of text (the noop count has no such limit)', async () => {
  assert.equal(CSV_KEEP_MAX, 25 * 1024 * 1024);
  const bytes = utf8(`A;B\n${'Testdaten;1\n'.repeat(20)}`);
  await assert.rejects(streamed(bytes, 16, { keep: true, keepMax: 100 }), (e) => e.status === 400 && /more than 100 bytes of rows/.test(e.message));
  assert.equal((await streamed(bytes, 16, { keep: false, keepMax: 100 })).count, 20);
});

test('csvParser count(): each record as its number of fields, the same records left out as before', () => {
  for (const text of TEXTS) {
    for (let size = 1; size <= text.length; size += 3) {
      const p = csvParser(';');
      p.count();
      const out = [];
      for (let i = 0; i < text.length; i += size) out.push(...p.push(text.slice(i, i + size)));
      out.push(...p.end());
      assert.deepEqual(out, csvRecords(text, ';').map((r) => r.length), `${JSON.stringify(text)} in chunks of ${size}`);
    }
  }
});

test('readCsvStream: counting gives the count of keeping, whatever the chunks (a record begun with the header\'s chunk)', async () => {
  const bytes = utf8('NAME;WERT;X\n"a;b";1;\n;2;3\n"q""";;\nzz;"x\ny";9\n');
  for (let chunk = 1; chunk <= bytes.length; chunk += 1) {
    // eslint-disable-next-line no-await-in-loop
    const [kept, counted] = await Promise.all([streamed(bytes, chunk, { keep: true }), streamed(bytes, chunk, { keep: false })]);
    assert.equal(counted.count, kept.records.length, `chunks of ${chunk}`);
    assert.equal(counted.count, 4);
  }
  await assert.rejects(streamed(utf8('A;B\n1;2\n3;4;5\n'), 6, { keep: false }), /line 3: 3 fields, the header has 2/);
});
