/* order 161: the file drop: POST /api/import/drop (signed in or the import token) routes a file by the plan number in its name (HHMMSS_<plan>_<name>.<ext>) to that plan's connector; the same timed steps; one bad row refuses the whole file and nothing is written; a name without a known plan number is refused with a clear message. The monitor's drop helpers. Invented rows only. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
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
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid) } }; },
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
  ORIGINS, IMPORTS: d1(), IMPORT_TOKEN: 'import-token', ADMIN_API_KEY: 'k', OVERLAY_TOKEN: 'o',
});
globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  if (url.includes('/import-plans.json')) return Response.json({ data: SHEET });
  return new Response('', { status: 404 });
};
const drop = (e, name, body, headers = {}) => worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/drop', {
  method: 'POST',
  headers: {
    authorization: 'Bearer import-token', 'x-file-name': encodeURIComponent(name), 'content-type': 'application/octet-stream', ...headers,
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
  const big = await drop(e, '072122_9900_testdaten.csv', new Uint8Array(10 * 1024 * 1024 + 1));
  assert.equal(big.status, 413);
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
