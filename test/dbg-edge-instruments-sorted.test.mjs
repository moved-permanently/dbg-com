/* order 139: a sorted search with words in one D1 round trip (it took two: the count, then the page); the size guard inside the page query */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { itemsSql } from '../tools/workers/dbg-edge/src/api/instruments.js';

// A small database with the schema of tools/instruments/build.py, wrapped like Cloudflare D1.
function d1(rows) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE instruments (id INTEGER PRIMARY KEY, isin TEXT NOT NULL, wkn TEXT, symbol TEXT, name TEXT NOT NULL,
    type TEXT NOT NULL, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT NOT NULL, maturity TEXT, maturity_year INTEGER,
    strike REAL, segment TEXT, synthetic INTEGER NOT NULL DEFAULT 0);
  CREATE VIRTUAL TABLE instruments_fts USING fts5(name, isin, wkn, symbol, content='instruments', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
  CREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);`);
  const insert = db.prepare(`INSERT INTO instruments (id, isin, wkn, symbol, name, type, issuer, underlying, currency, venue, maturity,
    maturity_year, strike, segment, synthetic) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  rows.forEach((r, i) => insert.run(i + 1, r.isin, r.wkn ?? null, r.symbol ?? null, r.name, r.type, r.issuer ?? null,
    r.underlying ?? null, r.currency ?? 'EUR', r.venue, r.maturity ?? null, r.maturity ? Number(r.maturity.slice(0, 4)) : null,
    r.strike ?? null, r.segment ?? null, r.testData ? 1 : 0));
  db.exec("INSERT INTO instruments_fts(instruments_fts) VALUES('rebuild')");
  ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturity_year'].forEach((c) => db.exec(
    `INSERT INTO facet_all SELECT '${c}', ${c}, COUNT(*) FROM instruments WHERE ${c} IS NOT NULL GROUP BY ${c}`,
  ));
  db.exec(`CREATE TABLE facet_cube AS SELECT type, issuer, underlying, currency, venue, maturity, maturity_year, COUNT(*) AS n
    FROM instruments GROUP BY type, issuer, underlying, currency, venue, maturity`);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })), meta: { duration: 1.5 } }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.all())), sql: db };
}

const ROWS = [
  { isin: 'DE0007164600', wkn: '716460', symbol: 'SAP', name: 'SAP SE O.N.', type: 'Share', venue: 'Xetra' },
  { isin: 'DE0007236101', wkn: '723610', symbol: 'SIE', name: 'SIEMENS AG NA O.N.', type: 'Share', venue: 'Xetra' },
  { isin: 'IE00B4L5Y983', wkn: 'A0RPWH', symbol: 'EUNL', name: 'ISHARES CORE MSCI WORLD', type: 'ETF', issuer: 'iShares', venue: 'Xetra', currency: 'USD' },
  { isin: 'DE0008469594', symbol: 'FDAX', name: 'Future on DAX Index', type: 'Future', issuer: 'Eurex', underlying: 'DEUTSCHER AKTIENINDEX', venue: 'Eurex' },
  { isin: 'QZTVXF3Q7L67', wkn: 'QZTVXF', name: 'Turbo Long DAX 24.000', type: 'Knock-out', issuer: 'Mainufer Bank', underlying: 'DAX', venue: 'Frankfurt', strike: 24000, testData: true },
  { isin: 'QZVGNGCXNL20', wkn: 'QZVGNG', name: 'Turbo Short DAX 27.800 06/27', type: 'Knock-out', issuer: 'Taunus Capital', underlying: 'DAX', venue: 'Frankfurt', maturity: '2027-06-18', strike: 27800, testData: true },
  { isin: 'QZAAAAAAAA11', wkn: 'QZAAAA', name: 'Call Siemens 260 12/27', type: 'Optionsschein', issuer: 'Mainufer Bank', underlying: 'Siemens', venue: 'Frankfurt', maturity: '2027-12-17', strike: 260, testData: true },
  { isin: 'QZBBBBBBBB22', wkn: 'QZBBBB', name: 'Discount Münchener Rück 550 03/28', type: 'Discount-Zertifikat', issuer: 'Nordend Bank', underlying: 'Münchener Rück', venue: 'Frankfurt', maturity: '2028-03-17', strike: 550, testData: true },
];

/** the fake D1 above, counting what reaches it: batches and single statements */
function counted(db) {
  const calls = { batch: 0, all: 0 };
  const wrap = (st) => ({ ...st, bind: (...a) => wrap(st.bind(...a)), all: async () => { calls.all += 1; return st.all(); } });
  return {
    calls,
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: async (list) => { calls.batch += 1; calls.all -= list.length; return Promise.all(list.map((s) => s.all())); },
  };
}
const base = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};
const search = async (query, env) => {
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/instruments/search${query}`), env);
  return { status: res.status, body: await res.json(), timing: res.headers.get('server-timing') || '' };
};
const words = { words: true, fts: '"dax"*', ph: '?1', sql: 'id IN (SELECT rowid FROM instruments_fts WHERE instruments_fts MATCH ?1)' };

test('itemsSql: relevance walks the FTS list; a sort with words carries the size guard, a constant the database checks once', () => {
  assert.match(itemsSql([words], 'relevance'), /FROM instruments_fts JOIN instruments i ON i\.id = instruments_fts\.rowid[\s\S]*ORDER BY instruments_fts\.rowid$/);
  const sorted = itemsSql([words], 'name', { sortMax: 250000 });
  assert.match(sorted, /\(SELECT COUNT\(\*\) FROM instruments_fts WHERE instruments_fts MATCH \?1\) <= 250000/);
  assert.match(sorted, /ORDER BY name, id$/);
  assert.doesNotMatch(itemsSql([{ facet: 'venue', sql: 'venue IN (?1)' }], 'name', { sortMax: 9 }), /COUNT/, 'no words: no guard (the count runs first, as before)');
  assert.doesNotMatch(itemsSql([words], 'maturity'), /COUNT/, 'no sortMax: no guard');
  const db = d1(ROWS).sql;
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${sorted} LIMIT 20`).all('"dax"*').map((r) => r.detail);
  assert.ok(plan.some((d) => /^SCALAR SUBQUERY/.test(d)), plan.join(' | '));
  assert.ok(plan.includes('USE TEMP B-TREE FOR ORDER BY'), 'the hits are sorted (no index on name)');
  assert.equal(db.prepare(`${sorted} LIMIT 20`).all('"dax"*').length, 3);
  assert.equal(db.prepare(`${itemsSql([words], 'name', { sortMax: 2 })} LIMIT 20`).all('"dax"*').length, 0, 'over the guard: no rows read');
});

test('a sorted search with words: one D1 batch (the count and the page together), the same items in the same order', async () => {
  const db = counted(d1(ROWS));
  const r = await search('?q=dax&sort=name', { ...base, INSTRUMENTS: db });
  assert.equal(r.status, 200);
  assert.deepEqual(db.calls, { batch: 1, all: 0 });
  assert.deepEqual(r.body.items.map((i) => i.name), ['Future on DAX Index', 'Turbo Long DAX 24.000', 'Turbo Short DAX 27.800 06/27']);
  assert.equal(r.body.total, 3);
  assert.match(r.timing, /batch;dur=/);
  assert.doesNotMatch(r.timing, /stats;dur=/);
  const m = await search('?q=dax&sort=maturity', { ...base, INSTRUMENTS: counted(d1(ROWS)) });
  assert.deepEqual(m.body.items.map((i) => i.name), ['Turbo Short DAX 27.800 06/27', 'Future on DAX Index', 'Turbo Long DAX 24.000'], 'with a maturity first, those without last');
});

test('the guard: too many hits answers 400 too-broad as before, in the same batch; words narrowed by a filter below the limit still answer', async () => {
  const db = counted(d1(ROWS));
  const broad = await search('?q=dax&sort=name', { ...base, INSTRUMENTS: db, INSTRUMENTS_SORT_MAX: '2' });
  assert.equal(broad.status, 400);
  assert.equal(broad.body.error, 'too-broad');
  assert.deepEqual(db.calls, { batch: 1, all: 0 });
  const narrowed = counted(d1(ROWS));
  const r = await search('?q=dax&type=Future&sort=name', { ...base, INSTRUMENTS: narrowed, INSTRUMENTS_SORT_MAX: '2' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items.map((i) => i.name), ['Future on DAX Index']);
  assert.deepEqual(narrowed.calls, { batch: 1, all: 1 }, '3 word hits over the guard of 2, 1 after the filter: the page once more without it');
});

test('sorting by filters only (no words) stays as it was: the count first, then the page', async () => {
  const db = counted(d1(ROWS));
  const r = await search('?venue=Frankfurt&sort=name', { ...base, INSTRUMENTS: db });
  assert.equal(r.status, 200);
  assert.deepEqual(db.calls, { batch: 0, all: 2 });
});

test('the cron also warms the name-sorted page of each warm word (all its hits), guarded at WARM_SORT_MAX so a broad word reads nothing', async () => {
  const { WARM_SORT_MAX, warmWords } = await import('../tools/workers/dbg-edge/src/api/instruments.js');
  assert.equal(WARM_SORT_MAX, 50000);
  const db = d1(ROWS);
  const seen = [];
  const { prepare } = db;
  db.prepare = (sql) => { seen.push(sql); return prepare(sql); };
  let pending = Promise.resolve();
  const ctx = { waitUntil: (p) => { pending = p; } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"data":[]}', { headers: { 'content-type': 'application/json' } });
  try {
    worker.scheduled({ scheduledTime: Date.UTC(2026, 11, 1, 3, 0) }, { ...base, INSTRUMENTS: db }, ctx);
    await pending;
  } finally {
    globalThis.fetch = realFetch;
  }
  const sorted = seen.filter((sql) => /ORDER BY name, id/.test(sql));
  assert.equal(sorted.length, warmWords(new Date(Date.UTC(2026, 11, 1, 3, 0))).length, 'one sorted page per warm word');
  sorted.forEach((sql) => assert.match(sql, /\) <= 50000 ORDER BY name, id LIMIT 20/));
  const firstSorted = seen.findIndex((sql) => /ORDER BY name, id/.test(sql));
  assert.ok(seen.slice(0, firstSorted).some((sql) => /ORDER BY instruments_fts\.rowid/.test(sql)), 'after the word\'s unsorted search');
});
