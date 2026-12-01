import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import {
  validIsin, parseInstruments, sampleInstrumentsCsv,
} from '../tools/workers/dbg-edge/src/import/instruments.js';

// Cloudflare D1 on node:sqlite: the instrument schema of tools/instruments/build.py, and the
// import tables; `run` and `RETURNING` as D1 has them.
function wrap(db) {
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
  });
  return {
    prepare: (sql) => statement(sql),
    batch: async (list) => Promise.all(list.map((s) => s.all())), // D1: every statement's results
    sql: db,
  };
}

function instrumentsDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE instruments (id INTEGER PRIMARY KEY, isin TEXT NOT NULL, wkn TEXT, symbol TEXT, name TEXT NOT NULL,
    type TEXT NOT NULL, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT NOT NULL, maturity TEXT, maturity_year INTEGER,
    strike REAL, segment TEXT, synthetic INTEGER NOT NULL DEFAULT 0);
  CREATE VIRTUAL TABLE instruments_fts USING fts5(name, isin, wkn, symbol, content='instruments', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
  CREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);
  INSERT INTO instruments (isin, wkn, symbol, name, type, venue, currency)
    VALUES ('DE0007164600', '716460', 'SAP', 'SAP SE O.N.', 'Share', 'Xetra', 'EUR');
  INSERT INTO instruments_fts(instruments_fts) VALUES('rebuild');`);
  ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturity_year'].forEach((c) => db.exec(
    `INSERT INTO facet_all SELECT '${c}', ${c}, COUNT(*) FROM instruments WHERE ${c} IS NOT NULL GROUP BY ${c}`,
  ));
  db.exec(`CREATE TABLE facet_cube AS SELECT type, issuer, underlying, currency, venue, maturity, maturity_year, COUNT(*) AS n
    FROM instruments GROUP BY type, issuer, underlying, currency, venue, maturity`);
  return wrap(db);
}

function importsDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  return wrap(db);
}

const env = (extra = {}) => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  INSTRUMENTS: instrumentsDb(),
  IMPORTS: importsDb(),
  ADMIN_API_KEY: 'admin-key',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  GATE_COOKIE_KEY: 'cookie-key',
  ...extra,
});

const auth = { authorization: 'Bearer import-token' };
const call = (e, path, { method = 'GET', headers = auth, body } = {}) => worker.fetch(
  new Request(`https://deutsche-boerse.goeslive.today${path}`, { method, headers, body }),
  e,
);
const search = async (e, query) => (await call(e, `/api/instruments/search${query}`, { headers: {} })).json();

const HEADER = 'isin,wkn,name,type,issuer,underlying,currency,venue,maturity,strike';

test('validIsin checks country, length and the check digit', () => {
  assert.equal(validIsin('DE0007164600'), true);
  assert.equal(validIsin('US0378331005'), true);
  assert.equal(validIsin('QZTVXF3Q7L67'), true);
  assert.equal(validIsin('DE0007164601'), false, 'wrong check digit');
  assert.equal(validIsin('DE000716460'), false);
  assert.equal(validIsin('de0007164600'), false);
});

test('parseInstruments: rows with numbers and dates; a bad file is refused as a whole with the row named', () => {
  const rows = parseInstruments(`${HEADER}\nQZTVXF3Q7L67,QZTVXF,"Turbo Long DAX 24.000",Knock-out,Mainufer Bank,DAX,EUR,Frankfurt,2027-06-18,24000\n`);
  assert.deepEqual(rows, [{
    isin: 'QZTVXF3Q7L67',
    wkn: 'QZTVXF',
    name: 'Turbo Long DAX 24.000',
    type: 'Knock-out',
    issuer: 'Mainufer Bank',
    underlying: 'DAX',
    currency: 'EUR',
    venue: 'Frankfurt',
    maturity: '2027-06-18',
    strike: 24000,
  }]);
  const refused = (csv, pattern) => assert.throws(() => parseInstruments(csv), (e) => e.status === 400 && pattern.test(e.message));
  refused('isin,name\nDE0007164600,SAP', /type.*venue|columns/);
  refused(`${HEADER}\nDE0007164601,,X,Share,,,EUR,Xetra,,`, /row 2.*check digit/);
  refused(`${HEADER}\nDE0007164600,,,Share,,,EUR,Xetra,,`, /row 2.*name/);
  refused(`${HEADER}\nDE0007164600,,X,Share,,,EUR,Xetra,18.06.2027,`, /row 2.*maturity/);
  refused(`${HEADER}\nDE0007164600,,X,Share,,,EUR,Xetra,,\nDE0007164600,,Y,Share,,,EUR,Xetra,,`, /row 3.*twice/);
  refused(HEADER, /no rows/);
});

test('sampleInstrumentsCsv: three new demo products with valid ISINs, different on every import', () => {
  const a = parseInstruments(sampleInstrumentsCsv(new Date('2026-11-30T19:20:05Z')));
  const b = parseInstruments(sampleInstrumentsCsv(new Date('2026-11-30T19:20:06Z')));
  assert.equal(a.length, 3);
  assert.ok(a.every((r) => validIsin(r.isin) && r.isin.startsWith('QZ')));
  assert.equal(new Set(a.map((r) => r.isin)).size, 3);
  assert.equal(new Set(a.map((r) => r.wkn)).size, 3, 'every product has its own WKN');
  assert.notDeepEqual(a.map((r) => r.isin), b.map((r) => r.isin));
});

test('POST /api/import/instruments: records go straight into the product search, timed per step', async () => {
  const e = env();
  const before = await search(e, '');
  const res = await call(e, '/api/import/instruments', { method: 'POST', headers: { ...auth, 'content-type': 'text/csv' } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.feed, 'instruments');
  assert.equal(body.count, 3);
  assert.deepEqual(body.steps.map((s) => s.step), ['parse', 'store', 'verify']);
  assert.ok(body.steps.every((s) => typeof s.ms === 'number'));
  const [first] = body.isins;
  assert.equal(body.url, `https://deutsche-boerse.goeslive.today/dbg-de/produktsuche?q=${first}`);
  const found = await search(e, `?q=${first}`);
  assert.equal(found.total, 1);
  assert.equal(found.items[0].testData, true, 'demo feed rows are marked as test data');
  const after = await search(e, '');
  assert.equal(after.total, before.total + 3, 'the unfiltered count grows');
  assert.equal(after.facets.venue.Frankfurt, 3);
  const words = await search(e, `?q=${encodeURIComponent(found.items[0].name.split(' ').slice(0, 2).join(' '))}&venue=Frankfurt`);
  assert.ok(words.items.some((i) => i.isin === first), 'the name is in the full-text index');
  const runs = await (await call(e, '/api/import/runs')).json();
  assert.equal(runs.items[0].feed, 'instruments');
  assert.equal(runs.items[0].ok, true);
});

test('importing a known ISIN again updates it instead of adding a second row', async () => {
  const e = env();
  const csv = `${HEADER}\nQZTVXF3Q7L67,QZTVXF,Turbo Long DAX 24.000,Knock-out,Mainufer Bank,DAX,EUR,Frankfurt,,24000\n`;
  await call(e, '/api/import/instruments', { method: 'POST', headers: { ...auth, 'content-type': 'text/csv' }, body: csv });
  const renamed = csv.replace('Turbo Long DAX 24.000', 'Turbo Long DAX 24.500 Neu');
  const res = await call(e, '/api/import/instruments', { method: 'POST', headers: { ...auth, 'content-type': 'text/csv' }, body: renamed });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).updated, 1);
  const found = await search(e, '?q=QZTVXF3Q7L67');
  assert.equal(found.total, 1);
  assert.equal(found.items[0].name, 'Turbo Long DAX 24.500 Neu');
  assert.ok((await search(e, '?q=neu&venue=Frankfurt')).items.some((i) => i.isin === 'QZTVXF3Q7L67'));
  assert.ok(!(await search(e, '?q=24.000&venue=Frankfurt')).items.some((i) => i.isin === 'QZTVXF3Q7L67'), 'old name left the index');
});

test('a bad instrument file answers 400 and changes nothing; sample and news stay apart', async () => {
  const e = env();
  const before = await search(e, '');
  const bad = `${HEADER}\nQZTVXF3Q7L67,,Turbo,Knock-out,,,EUR,Frankfurt,,\nDE0007164601,,X,Share,,,EUR,Xetra,,`;
  const res = await call(e, '/api/import/instruments', { method: 'POST', headers: { ...auth, 'content-type': 'text/csv' }, body: bad });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /row 3/);
  assert.equal((await search(e, '')).total, before.total);
  assert.equal((await search(e, '?q=QZTVXF3Q7L67')).total, 0, 'not even the good first row');
  assert.equal((await call(e, '/api/import/instruments', { method: 'POST', headers: {} })).status, 401);
  const sample = await (await call(e, '/api/import/sample/instruments', { headers: {} })).json();
  assert.equal(sample.contentType, 'text/csv');
  assert.equal(parseInstruments(sample.body).length, 3);
  await call(e, '/api/import/instruments', { method: 'POST', headers: { ...auth, 'content-type': 'text/csv' } });
  const news = await (await call(e, '/api/news?source=feeds', { headers: {} })).json();
  assert.equal(news.items.length, 0, 'instrument imports are no news items');
});

test('with the search cache on, an import is visible in the search right after it answers', async () => {
  const store = new Map();
  const cache = {
    match: async (req) => store.get(req.url ?? req)?.clone(),
    put: async (req, res) => { store.set(req.url ?? req, res.clone()); },
  };
  const e = env({ SEARCH_CACHE: cache });
  const before = await search(e, '');
  const cached = await call(e, '/api/instruments/search', { headers: {} });
  assert.equal(cached.headers.get('x-search-cache'), 'hit');
  const res = await call(e, '/api/import/instruments', { method: 'POST', headers: { ...auth, 'content-type': 'text/csv' } });
  assert.equal(res.status, 200);
  const after = await search(e, '');
  assert.equal(after.total, before.total + 3, 'not the cached answer from before the import');
});
