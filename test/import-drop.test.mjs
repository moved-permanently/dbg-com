/* order 161: the file drop: POST /api/import/drop (signed in or the import token) routes a file by the plan number in its name (HHMMSS_<plan>_<name>.<ext>) to that plan's connector; the same timed steps; one bad row refuses the whole file and nothing is written; a name without a known plan number is refused with a clear message. The monitor's drop helpers. Invented rows only. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { fakeR2 } from './fixtures/fake-r2.mjs';
import {
  dropRequest, dropSummary, runDrop, dropRoute, partsFor, keptText, DROP_REQUEST_MAX, PART_SIZE,
} from '../blocks/import-center/drop-core.js';
import { runRows } from '../blocks/import-center/import-core.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE plan_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT NOT NULL, feed TEXT NOT NULL,
    at TEXT NOT NULL, ok INTEGER, ms INTEGER, summary TEXT, error TEXT);
    CREATE TABLE runs (id INTEGER PRIMARY KEY AUTOINCREMENT, feed TEXT NOT NULL, path TEXT, url TEXT, title TEXT,
    ok INTEGER NOT NULL, steps TEXT NOT NULL, total_ms INTEGER, at TEXT NOT NULL, by TEXT, indexed_ms INTEGER);`);
  const st = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return {
    db,
    prepare: (sql) => st(sql),
    batch: async (list) => list.map((s) => {
      const r = db.prepare(s.sql).run(...s.args);
      return { success: true, meta: { last_row_id: Number(r.lastInsertRowid) } };
    }),
  };
}
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const SHEET = [
  { plan: 'Xetra: alle handelbaren Instrumente', feed: 'xetra-instruments', every: '6h', active: 'no' },
  { plan: 'Testdaten: Datei-Drop (CSV)', number: '9900', connector: 'csv', target: 'noop', columns: 'NAME=name; WERT=value', source: 'drop', active: 'yes' },
  { plan: 'Testdaten: Datei-Drop (ZIP)', number: '9901', connector: 'zip-csv', target: 'noop', source: 'drop', active: 'yes' },
  { plan: 'Testdaten: XLS (order 162)', number: '9902', connector: 'xls', target: 'noop', source: 'drop', active: 'yes' },
];
const env = () => ({
  ORIGINS, IMPORTS: d1(), IMPORT_TOKEN: 'import-token', ADMIN_API_KEY: 'k', OVERLAY_TOKEN: 'o', DROPS: fakeR2(),
});
globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  if (url.includes('/import-plans.json')) return Response.json({ data: SHEET });
  return new Response('', { status: 404 });
};
const sizeOf = (body) => (typeof body === 'string' ? new TextEncoder().encode(body).length : body.length);
// order 202: the drop needs the file's size (content-length), as a browser and curl send it
const drop = (e, name, body, headers = {}) => worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/drop', {
  method: 'POST',
  headers: {
    authorization: 'Bearer import-token', 'x-file-name': encodeURIComponent(name), 'content-type': 'application/octet-stream', 'content-length': String(sizeOf(body)), ...headers,
  },
  body,
}), e, { waitUntil: () => {} });

test('POST /api/import/drop: the plan number routes the file; the plan, connector, timed steps and result come back', async () => {
  const e = env();
  const res = await drop(e, '072122_9900_testdaten.csv', 'NAME;WERT\r\nTestdaten Börse®;1\r\nTestdaten Zwei;2\r\n');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.deepEqual([body.plan, body.number, body.connector, body.target], ['Testdaten: Datei-Drop (CSV)', 9900, 'csv', 'noop']);
  assert.deepEqual(body.file, {
    time: '07:21:22', number: 9900, name: 'testdaten', ext: 'csv', date: null, seq: null,
  });
  assert.deepEqual(body.steps.map((s) => s.step), ['source', 'read', 'map', 'write']);
  assert.deepEqual([body.steps[1].encoding, body.steps[1].delimiter, body.steps[2].rows], ['utf-8', ';', 2]);
  assert.equal(body.summary.checked, 2);
  assert.equal(e.IMPORTS.db.prepare('SELECT count(*) AS n FROM plan_runs WHERE ok = 1').get().n, 1, 'recorded as a plan run');
});

test('POST /api/import/drop: one bad row refuses the file (400, nothing written); a name off the rule or an unknown plan number is refused clearly', async () => {
  const e = env();
  const bad = await drop(e, '072122_9900_testdaten.csv', 'NAME;WERT\r\nTestdaten;1\r\nTestdaten kaputt\r\n');
  assert.equal(bad.status, 400);
  const b = await bad.json();
  assert.equal(b.ok, false);
  assert.match(b.message, /072122_9900_testdaten\.csv: line 3: 1 fields, the header has 2/);
  assert.deepEqual(b.steps.map((s) => s.step), ['source']);
  const name = await drop(e, 'testdaten.csv', 'A;B\n1;2\n');
  assert.equal(name.status, 400);
  assert.match((await name.json()).message, /HHMMSS_<plan number>_<name>\.<ext>/);
  const unknown = await drop(e, '072122_4711_testdaten.csv', 'A;B\n1;2\n');
  assert.equal(unknown.status, 400);
  assert.match((await unknown.json()).message, /no plan has the number 4711/);
  // order 162 built the xls connector: a file that is no Excel file is refused
  const xls = await drop(e, '193730_9902_Testdaten_260917_12.xls', 'x');
  assert.equal(xls.status, 400);
  assert.match((await xls.json()).message, /no Excel file \(xls or xlsx\)/);
  const anon = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/drop', { method: 'POST', headers: { 'x-file-name': '072122_9900_x.csv' }, body: 'A\n1\n' }), e, { waitUntil: () => {} });
  assert.equal(anon.status, 401);
  // order 202: one request carries up to 100 MB (the zone's limit); a larger body is told the part-wise route
  const big = await drop(e, '072122_9900_testdaten.csv', 'A;B\n1;2\n', { 'content-length': '100000001' });
  assert.equal(big.status, 413);
  assert.match((await big.json()).message, /in parts: POST \/api\/import\/drop\/start/);
});

test('dropRequest, runDrop and dropSummary (the monitor): the file as the body with its name; the summary line', async () => {
  const file = new File(['NAME;WERT\n'], '072122_9900_testdaten.csv', { type: 'text/csv' });
  const req = dropRequest(file);
  assert.equal(req.url, '/api/import/drop');
  assert.equal(req.init.method, 'POST');
  assert.equal(req.init.credentials, 'include');
  assert.equal(req.init.headers['x-file-name'], '072122_9900_testdaten.csv');
  assert.equal(req.init.body, file);
  const fetchFn = async () => new Response(JSON.stringify({ ok: false, error: 'refused', message: 'x.csv: line 3: 1 fields, the header has 2', steps: [{ step: 'source', ms: 1 }] }), { status: 400 });
  const r = await runDrop(file, { fetchFn });
  assert.deepEqual([r.ok, r.error.message, r.result.steps.length], [false, 'x.csv: line 3: 1 fields, the header has 2', 1]);
  assert.equal(dropSummary({
    plan: 'Testdaten: Datei-Drop (CSV)', number: 9900, connector: 'csv', summary: { checked: 2 }, steps: [{ step: 'read', files: 1, records: 2, encoding: 'windows-1252', delimiter: ';' }],
  }), 'Plan 9900 (Testdaten: Datei-Drop (CSV)) · connector csv · 1 file, 2 records · Windows-1252, separator ; · 2 rows checked');
  assert.equal(dropSummary({
    plan: 'Z', number: 9901, connector: 'zip-csv', summary: { checked: 5 }, steps: [{ step: 'read', files: 2, records: 5, encoding: 'utf-8-bom', delimiter: ',' }],
  }), 'Plan 9901 (Z) · connector zip-csv · 2 files, 5 records · UTF-8 with BOM, separator , · 5 rows checked');
});

// order 202: files over one request's limit (100 MB, the zone's request-body limit) go part-wise:
// start, parts of 64 MiB (R2 multipart: every part but the last at least 5 MiB, all of one size),
// complete. A failed drop stays stored for a retry for 7 days. Invented sizes only.
test('dropRoute and partsFor (the monitor): one request up to 100 MB, else parts of 64 MiB', () => {
  assert.equal(DROP_REQUEST_MAX, 100_000_000);
  assert.equal(PART_SIZE, 64 * 1024 * 1024);
  assert.equal(dropRoute(1), 'single');
  assert.equal(dropRoute(100_000_000), 'single');
  assert.equal(dropRoute(100_000_001), 'parts');
  assert.deepEqual(partsFor(150_000_000), [
    { part: 1, offset: 0, length: 67108864 },
    { part: 2, offset: 67108864, length: 67108864 },
    { part: 3, offset: 134217728, length: 15782272 },
  ]);
  assert.deepEqual(partsFor(10), [{ part: 1, offset: 0, length: 10 }]);
  assert.deepEqual(partsFor(128 * 1024 * 1024).map((p) => p.length), [67108864, 67108864], 'no empty last part');
  assert.equal(partsFor(20, 8).length, 3);
});

test('runDrop part-wise: start, every part with its number, complete; the answer read like a drop', async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push(`${init.method} ${url} ${init.body?.size ?? ''}`.trim());
    if (url.endsWith('/start')) return Response.json({ key: 'drops/2026-12-04/091512-9901-ab12cd/091512_9901_t.zip', uploadId: 'U1' });
    if (url.includes('/part?')) return Response.json({ part: Number(new URL(url, 'https://x').searchParams.get('part')), etag: 'e' });
    return Response.json({ ok: true, plan: 'Z', number: 9901, steps: [{ step: 'source', ms: 1, bytes: 20, parts: 3 }] });
  };
  const file = new File(['x'.repeat(20)], '091512_9901_t.zip');
  const seen = [];
  const r = await runDrop(file, {
    fetchFn, requestMax: 10, partSize: 8, onProgress: (p) => seen.push(p),
  });
  assert.equal(r.ok, true);
  const key = encodeURIComponent('drops/2026-12-04/091512-9901-ab12cd/091512_9901_t.zip');
  assert.deepEqual(calls, [
    'POST /api/import/drop/start',
    `PUT /api/import/drop/part?key=${key}&upload=U1&part=1 8`,
    `PUT /api/import/drop/part?key=${key}&upload=U1&part=2 8`,
    `PUT /api/import/drop/part?key=${key}&upload=U1&part=3 4`,
    `POST /api/import/drop/complete?key=${key}&upload=U1`,
  ]);
  assert.deepEqual(seen, [{ part: 1, parts: 3 }, { part: 2, parts: 3 }, { part: 3, parts: 3 }]);
});

test('runDrop part-wise: a refused part aborts the upload and says why', async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push(`${init.method} ${url.split('?')[0]}`);
    if (url.endsWith('/start')) return Response.json({ key: 'drops/2026-12-04/091512-9901-ab12cd/091512_9901_t.zip', uploadId: 'U1' });
    if (url.includes('/part?')) return Response.json({ error: 'bad-part', message: 'part 2: Testdaten refused' }, { status: 400 });
    return Response.json({ ok: true, aborted: true });
  };
  const r = await runDrop(new File(['x'.repeat(20)], '091512_9901_t.zip'), { fetchFn, requestMax: 10, partSize: 8 });
  assert.equal(r.ok, false);
  assert.equal(r.error.message, 'part 2: Testdaten refused');
  assert.deepEqual(calls, ['POST /api/import/drop/start', 'PUT /api/import/drop/part', 'POST /api/import/drop/abort']);
});

test('dropSummary and keptText: the file\'s size (and parts); how long a failed drop is kept', () => {
  assert.equal(dropSummary({
    plan: 'Z', number: 9901, connector: 'zip-csv', steps: [{ step: 'source', bytes: 150000000, parts: 3 }, { step: 'read', files: 2, records: 5 }],
  }), 'Plan 9901 (Z) · 150,000,000 bytes in 3 parts · connector zip-csv · 2 files, 5 records');
  assert.equal(dropSummary({
    plan: 'Z', number: 9901, connector: 'zip-csv', steps: [{ step: 'source', bytes: 1234 }],
  }), 'Plan 9901 (Z) · 1,234 bytes · connector zip-csv');
  assert.equal(
    keptText({ kept: true, keptUntil: '2026-12-11T09:15:12.000Z', keptDays: 7 }, { timeZone: 'Europe/Berlin' }),
    'The file is kept for a retry until 11 Dec 2026, 10:15 (7 days), then deleted.',
  );
  assert.equal(keptText({ kept: false }), 'The stored file was deleted after the import.');
  assert.equal(keptText(null), '');
});

test('runRows: the drop\'s size and parts, and a retry while a failed drop is kept', () => {
  const [row, gone] = runRows([
    {
      feed: 'plan-367', title: 'x', ok: false, at: '2026-12-04T09:15:12Z', steps: [], drop: { key: 'drops/k', size: 150000000, parts: 3, state: 'kept', keptUntil: '2026-12-11T09:15:12.000Z' },
    },
    {
      feed: 'plan-367', title: 'y', ok: true, at: '2026-12-04T09:15:12Z', steps: [], drop: { key: 'drops/j', size: 1234, parts: null, state: 'deleted' },
    },
  ], { timeZone: 'Europe/Berlin' });
  assert.equal(row.size, '150,000,000 bytes in 3 parts');
  assert.equal(row.retryKey, 'drops/k');
  assert.equal(gone.size, '1,234 bytes');
  assert.equal(gone.retryKey, null);
});

// order 202: the routes end to end with an R2 bucket in memory: the drop stored and read in
// ranges, the part-wise route, retention and retry. Invented rows only (Testdaten).
const call = (e, method, path, { body, headers = {} } = {}) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, {
  method,
  headers: {
    authorization: 'Bearer import-token', ...(body !== undefined ? { 'content-length': String(sizeOf(body)) } : {}), ...headers,
  },
  body,
}), e, { waitUntil: () => {} });
const MiB = 1024 * 1024;

test('the drop is stored in R2, read from there and deleted once its import finished ok', async () => {
  const e = env();
  const res = await drop(e, '091512_9900_testdaten.csv', 'NAME;WERT\nTestdaten Eins;1\nTestdaten Zwei;2\n');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.stored.state, 'deleted');
  assert.equal(body.stored.kept, false);
  assert.match(body.stored.key, /^drops\/\d{4}-\d{2}-\d{2}\/\d{6}-9900-[a-z0-9]{6}\/091512_9900_testdaten\.csv$/);
  assert.equal(body.steps[0].bytes, 44);
  assert.equal(body.steps[0].key, body.stored.key);
  assert.equal(e.DROPS.objects.size, 0, 'deleted after the ok import');
  assert.equal(body.retention.keptDays, 7);
  // a file for an unknown plan is never stored
  const unknown = await drop(e, '091512_4711_testdaten.csv', 'A;B\n1;2\n');
  assert.equal(unknown.status, 400);
  assert.equal(e.DROPS.objects.size, 0);
  assert.equal(e.IMPORTS.db.prepare("SELECT count(*) AS n FROM drops WHERE plan = 4711").get().n, 0);
  // a file without its size is not taken (it streams into R2, which needs the length)
  const none = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/drop', { method: 'POST', headers: { authorization: 'Bearer import-token', 'x-file-name': '091512_9900_x.csv' }, body: 'A\n1\n' }), e, { waitUntil: () => {} });
  assert.equal(none.status, 411);
});

test('a refused drop is kept 7 days for a retry; the retry reads the stored copy', async () => {
  const e = env();
  const res = await drop(e, '091512_9900_testdaten.csv', 'NAME;WERT\nTestdaten;1\nTestdaten kaputt\n');
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.stored.state, 'kept');
  assert.equal(Date.parse(body.stored.keptUntil) - Date.parse(body.stored.at), 7 * 86400000);
  assert.equal(e.DROPS.objects.size, 1);
  const { key } = body.stored;
  const listed = await (await call(e, 'GET', '/api/import/drops')).json();
  assert.deepEqual([listed.items.length, listed.items[0].state, listed.retention.keptDays], [1, 'kept', 7]);
  assert.match(listed.retention.rule, /deleted 7 days after it was stored/);
  // the file is fixed in the store (as if the plan's mapping had changed): the retry imports it
  const [stored] = [...e.DROPS.objects.values()];
  stored.bytes = new TextEncoder().encode('NAME;WERT\nTestdaten;1\nTestdaten heil;2\n');
  const again = await call(e, 'POST', `/api/import/drop/retry?key=${encodeURIComponent(key)}`);
  const a = await again.json();
  assert.equal(again.status, 200);
  assert.equal(a.summary.checked, 2);
  assert.deepEqual([a.stored.state, a.stored.tries], ['deleted', 2]);
  assert.equal(e.DROPS.objects.size, 0);
  const twice = await call(e, 'POST', `/api/import/drop/retry?key=${encodeURIComponent(key)}`);
  assert.equal(twice.status, 409);
  assert.equal((await call(e, 'POST', '/api/import/drop/retry?key=..%2Fx')).status, 400);
});

test('a kept drop the lifecycle rule removed answers 410 on a retry', async () => {
  const e = env();
  const body = await (await drop(e, '091512_9900_testdaten.csv', 'NAME;WERT\nx\n')).json();
  e.DROPS.objects.clear();
  const gone = await call(e, 'POST', `/api/import/drop/retry?key=${encodeURIComponent(body.stored.key)}`);
  assert.equal(gone.status, 410);
  assert.match((await gone.json()).message, /deletes a drop 7 days after it was stored/);
});

/** an invented ZIP of stored CSV entries (method 0) */
function storedZip(files) {
  const enc = new TextEncoder();
  const crcOf = (b) => {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i += 1) {
      c ^= b[i];
      for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunks = [];
  const dir = [];
  let at = 0;
  files.forEach(({ name, data }) => {
    const n = enc.encode(name);
    const crc = crcOf(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, n.length, true);
    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true); head.setUint32(16, crc, true); head.setUint32(20, data.length, true);
    head.setUint32(24, data.length, true); head.setUint16(28, n.length, true); head.setUint32(42, at, true);
    chunks.push(new Uint8Array(local.buffer), n, data);
    dir.push(new Uint8Array(head.buffer), n);
    at += 30 + n.length + data.length;
  });
  const cdLength = dir.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdLength, true); end.setUint32(16, at, true);
  const all = [...chunks, ...dir, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let o = 0;
  all.forEach((c) => { out.set(c, o); o += c.length; });
  return out;
}

test('part-wise: start (plan checked), parts of one size, complete runs the import read in ranges; abort gives up', async () => {
  const e = env();
  const rows = (from, n) => Array.from({ length: n }, (_, i) => `Testdaten ${from + i};${(from + i) * 7}`).join('\n');
  const enc = new TextEncoder();
  const zipBytes = storedZip([
    { name: 'teil-1.csv', data: enc.encode(`NAME;WERT\n${rows(0, 300000)}\n`) },
    { name: 'teil-2.csv', data: enc.encode(`NAME;WERT\n${rows(300000, 200000)}\n`) },
  ]);
  assert.ok(zipBytes.length > 11 * MiB, `an invented ZIP of ${zipBytes.length} bytes`);
  const name = '091512_9901_testdaten.zip';
  const refused = await call(e, 'POST', '/api/import/drop/start', { headers: { 'x-file-name': '091512_4711_testdaten.zip' } });
  assert.equal(refused.status, 400);
  const started = await (await call(e, 'POST', '/api/import/drop/start', { headers: { 'x-file-name': name } })).json();
  assert.match(started.key, /-9901-[a-z0-9]{6}\/091512_9901_testdaten\.zip$/);
  assert.equal(started.plan.connector, 'zip-csv');
  assert.equal(started.rules.partMin, 5 * MiB);
  const q = `key=${encodeURIComponent(started.key)}&upload=${started.uploadId}`;
  const size = 5 * MiB;
  const parts = [];
  for (let offset = 0; offset < zipBytes.length; offset += size) parts.push(zipBytes.subarray(offset, offset + size));
  assert.equal(parts.length, 3);
  assert.equal((await call(e, 'PUT', `/api/import/drop/part?${q}&part=0`, { body: parts[0] })).status, 400);
  // an incomplete set is refused at complete and can still be completed
  assert.equal((await call(e, 'PUT', `/api/import/drop/part?${q}&part=1`, { body: parts[0] })).status, 200);
  assert.equal((await call(e, 'PUT', `/api/import/drop/part?${q}&part=3`, { body: parts[2] })).status, 200);
  const early = await call(e, 'POST', `/api/import/drop/complete?${q}`);
  assert.equal(early.status, 400);
  assert.match((await early.json()).message, /part 2 is missing/);
  assert.equal((await call(e, 'PUT', `/api/import/drop/part?${q}&part=2`, { body: parts[1] })).status, 200);
  e.DROPS.reads.length = 0;
  const done = await call(e, 'POST', `/api/import/drop/complete?${q}`);
  const d = await done.json();
  assert.equal(done.status, 200, JSON.stringify(d).slice(0, 300));
  assert.equal(d.summary.checked, 500000);
  assert.deepEqual([d.steps[0].bytes, d.steps[0].parts], [zipBytes.length, 3]);
  assert.deepEqual([d.stored.parts, d.stored.state], [3, 'deleted']);
  assert.ok(e.DROPS.reads.every(([, , length]) => length < zipBytes.length), 'read in ranges, never whole');
  assert.equal(e.DROPS.reads.length, 6, 'the end, the directory, then per entry its header and its data');
  assert.equal(e.IMPORTS.db.prepare('SELECT count(*) AS n FROM drop_parts').get().n, 0);
  // abort
  const other = await (await call(e, 'POST', '/api/import/drop/start', { headers: { 'x-file-name': name } })).json();
  const q2 = `key=${encodeURIComponent(other.key)}&upload=${other.uploadId}`;
  await call(e, 'PUT', `/api/import/drop/part?${q2}&part=1`, { body: parts[0] });
  const aborted = await call(e, 'POST', `/api/import/drop/abort?${q2}`);
  assert.deepEqual(await aborted.json(), { ok: true, aborted: true, key: other.key });
  assert.equal((await call(e, 'PUT', `/api/import/drop/part?${q2}&part=2`, { body: parts[1] })).status, 409);
});

test('the recent imports show a dropped file\'s size and whether it is kept for a retry', async () => {
  const e = env();
  e.IMPORTS.db.exec(`INSERT INTO runs (feed, title, ok, steps, total_ms, at, by) VALUES ('plan-367', 'x', 0,
    '[{"step":"source","file":"091512_367_t.csv","bytes":12,"key":"drops/2026-12-04/091512-367-ab12cd/091512_367_t.csv"}]', 5, '2026-12-04T09:15:12Z', 't')`);
  await call(e, 'GET', '/api/import/drops');
  e.IMPORTS.db.exec(`INSERT INTO drops (key, name, plan, size, state, at, kept_until) VALUES
    ('drops/2026-12-04/091512-367-ab12cd/091512_367_t.csv', '091512_367_t.csv', 367, 12, 'kept', '2026-12-04T09:15:12Z', '2026-12-11T09:15:12.000Z')`);
  const { items } = await (await call(e, 'GET', '/api/import/runs')).json();
  assert.deepEqual([items[0].drop.size, items[0].drop.state, items[0].drop.keptUntil], [12, 'kept', '2026-12-11T09:15:12.000Z']);
});
