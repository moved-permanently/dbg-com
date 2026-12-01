/* order 64: a Xetra plan run with hundreds of changes stays under 1,000 D1 queries per invocation */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';

// Cloudflare D1 on node:sqlite, counting as the limits count (developers.cloudflare.com/d1/platform/limits):
// every prepare().first/all/run and every batch() is one query; statements per batch and bound
// parameters per statement are recorded too
function counted(db) {
  const seen = { calls: 0, batches: [], maxParams: 0 };
  const statement = (sql, args = []) => {
    seen.maxParams = Math.max(seen.maxParams, args.length);
    return {
      sql,
      args,
      bind: (...a) => statement(sql, a),
      all: async () => { seen.calls += 1; return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })), meta: { duration: 1 } }; },
      first: async () => { seen.calls += 1; const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
      run: async () => {
        seen.calls += 1;
        const r = db.prepare(sql).run(...args);
        return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } };
      },
    };
  };
  return {
    seen,
    sql: db,
    prepare: (sql) => statement(sql),
    batch: async (list) => {
      seen.calls += 1;
      seen.batches.push(list.length);
      return list.map((s) => ({ results: db.prepare(s.sql).all(...s.args).map((r) => ({ ...r })), meta: { duration: 1 } }));
    },
  };
}

const N = 8500; // real Xetra rows: a run may change or remove a tenth of them (850)
const isin = (i) => `DE${String(i).padStart(10, '0')}`;
const wkn = (i) => `W${String(i).padStart(5, '0')}`;

function instrumentsDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE instruments (id INTEGER PRIMARY KEY, isin TEXT NOT NULL, wkn TEXT, symbol TEXT, name TEXT NOT NULL,
    type TEXT NOT NULL, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT NOT NULL, maturity TEXT, maturity_year INTEGER,
    strike REAL, segment TEXT, synthetic INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX i_isin ON instruments(isin);
  CREATE VIRTUAL TABLE instruments_fts USING fts5(name, isin, wkn, symbol, content='instruments', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
  CREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);`);
  const add = db.prepare(`INSERT INTO instruments (isin, wkn, symbol, name, type, venue, currency, segment, synthetic)
    VALUES (?, ?, ?, ?, 'Share', 'Xetra', 'EUR', ?, 0)`);
  for (let i = 0; i < N; i += 1) add.run(isin(i), wkn(i), `S${i}`, `COMPANY ${i} AG`, i % 2 ? 'DAX' : 'MDAX');
  db.exec(`INSERT INTO instruments (isin, wkn, name, type, issuer, underlying, currency, venue, maturity, maturity_year, strike, segment, synthetic)
    VALUES ('QZ000000AAA1', 'Z00000', 'Turbo Demo', 'Knock-out', 'Mainufer Bank', 'DAX', 'EUR', 'Frankfurt', '2027-06-18', 2027, 24000, 'Zertifikate & Hebelprodukte', 1);
    INSERT INTO instruments_fts(instruments_fts) VALUES('rebuild');`);
  ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturity_year'].forEach((c) => db.exec(
    `INSERT INTO facet_all SELECT '${c}', ${c}, COUNT(*) FROM instruments WHERE ${c} IS NOT NULL GROUP BY ${c}`,
  ));
  db.exec(`CREATE TABLE facet_cube AS SELECT type, issuer, underlying, currency, venue, maturity, maturity_year, COUNT(*) AS n
    FROM instruments GROUP BY type, issuer, underlying, currency, venue, maturity`);
  return counted(db);
}

function env() {
  const imports = new DatabaseSync(':memory:');
  imports.exec(SCHEMA);
  return {
    ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live',
    INSTRUMENTS: instrumentsDb(),
    IMPORTS: counted(imports),
    ADMIN_API_KEY: 'admin-key',
    OVERLAY_TOKEN: 'overlay-token',
    IMPORT_TOKEN: 'import-token',
    GATE_COOKIE_KEY: 'cookie-key',
  };
}

// the Xetra list: rows 0-49 delisted, 50-849 renamed, 200 new lines, the rest unchanged
const HEAD = ['Product Status', 'Instrument Status', 'Instrument', 'ISIN', 'WKN', 'Mnemonic', 'Instrument Type',
  'Settlement Currency', 'Product Assignment Group Description', 'Tick Size 1'];
const line = (i, name, code = isin(i), w = wkn(i), segment = i % 2 ? 'DAX' : 'MDAX') => ['Active', 'Active', name, code, `000${w}`,
  `S${i}`, 'CS', 'EUR', segment, '0.001'].join(';');
const lines = [];
for (let i = 50; i < N; i += 1) lines.push(line(i, i < 850 ? `COMPANY ${i} AG (NEU)` : `COMPANY ${i} AG`));
for (let k = 0; k < 200; k += 1) lines.push(line(N + k, `NEWCO ${k} AG`, `DE9${String(k).padStart(9, '0')}`, `N${String(k).padStart(5, '0')}`));
const FILE = ['Market:;XETR', 'Date Last Update:;01.12.2026', HEAD.join(';'), ...lines].join('\n');

const PLANS = 'https://main--dbg-com--moved-permanently.aem.page/import-plans.json';
const DOWNLOADS = 'https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Tradable-Instruments-Xetra/Downloads';
const BLOB = '/resource/blob/1528/0123456789abcdef0123456789abcdef/data/t7-xetr-allTradableInstruments.csv';
const PLAN = {
  Plan: 'Xetra instruments', Feed: 'xetra-instruments', Every: '24h', Active: 'yes',
};
globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  if (url === PLANS) return Response.json({ total: 1, data: [PLAN] });
  if (url === DOWNLOADS) return new Response(`<a href="${BLOB}">CSV</a>`, { headers: { 'content-type': 'text/html' } });
  if (url.endsWith(BLOB)) return new Response(FILE, { headers: { 'content-type': 'text/csv' } });
  return new Response('', { status: 404 });
};

const call = (e, path, method = 'GET') => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, {
  method, headers: { authorization: 'Bearer import-token' },
}), e, { waitUntil: () => {} });
const search = async (e, q) => (await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/instruments/search${q}`), e)).json();

test('a plan run with 800 changed, 200 new and 50 removed Xetra rows: few D1 queries, the same result as row by row', async () => {
  const e = env();
  e.INSTRUMENTS.seen.calls = 0;
  const res = await call(e, `/api/import/plans/run?plan=${encodeURIComponent(PLAN.Plan)}`, 'POST');
  const body = await res.json();
  const { seen } = e.INSTRUMENTS;
  assert.equal(res.status, 200, JSON.stringify(body).slice(0, 300));
  assert.equal(body.ok, true);
  assert.deepEqual(body.summary, {
    fileDate: '2026-12-01', checked: N - 50 + 200, added: 200, changed: 800, removed: 50,
  });
  assert.ok(seen.calls <= 30, `${seen.calls} D1 queries for the run (row by row it was about 1,250)`);
  assert.ok(seen.batches.every((n) => n <= 500), `statements per batch: ${seen.batches.join(', ')}`);
  assert.ok(seen.maxParams <= 100, `${seen.maxParams} bound parameters in one statement`);
  assert.deepEqual(body.steps.map((s) => s.step), ['source', 'parse', 'compare', 'store', 'verify']);
  const verify = body.steps.find((s) => s.step === 'verify');
  assert.deepEqual([verify.found, verify.removedGone, verify.indexed], [true, true, 1000]);

  // what the run marks real, and what it leaves alone
  const renamed = await search(e, `?q=${isin(500)}`);
  assert.deepEqual([renamed.total, renamed.items[0].name, renamed.items[0].testData], [1, 'COMPANY 500 AG (NEU)', false]);
  const added = await search(e, '?q=DE9000000199');
  assert.deepEqual([added.total, added.items[0].name, added.items[0].testData, added.items[0].wkn], [1, 'NEWCO 199 AG', false, 'N00199']);
  assert.equal((await search(e, '?q=NEWCO')).total, 200, 'the new names are in the full-text index');
  assert.equal((await search(e, `?q=${isin(10)}`)).total, 0, 'a delisted row is gone');
  assert.equal((await search(e, `?q=${isin(5000)}`)).items[0].name, 'COMPANY 5000 AG', 'unchanged rows stay');
  assert.equal((await search(e, '?q=QZ000000AAA1')).items[0].testData, true, 'test data is not touched');
  const xetra = await search(e, '?venue=Xetra');
  assert.equal(xetra.total, N - 50 + 200);
  assert.equal(xetra.facets.type.Share, N - 50 + 200);
  const db = e.INSTRUMENTS.sql;
  assert.equal(db.prepare("SELECT SUM(n) AS n FROM facet_all WHERE facet = 'venue' AND value = 'Xetra'").get().n, N - 50 + 200);
  assert.equal(db.prepare("SELECT SUM(n) AS n FROM facet_cube WHERE venue = 'Xetra'").get().n, N - 50 + 200);

  // the run record in the import monitor, as before
  const runs = await (await call(e, '/api/import/runs')).json();
  assert.deepEqual([runs.items[0].feed, runs.items[0].ok, runs.items[0].by], ['xetra', true, 'import token']);
  assert.match(runs.items[0].title, /^Xetra-Instrumentliste vom 01\.12\.2026: 8\.650 geprüft, 200 neu, 800 geändert, 50 entfernt$/);
});
