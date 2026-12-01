/* order 60: an instrument file costs a bounded number of D1 calls (1,000 per Worker invocation) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { validIsin, chunks, facetTotals } from '../tools/workers/dbg-edge/src/import/instruments.js';

// Cloudflare D1 on node:sqlite, counting what the limits count: every prepare().first/all/run and
// every batch() is one query against the 1,000 per invocation (a batch counts once,
// developers.cloudflare.com/d1/platform/limits); also the statements per batch and the bound
// parameters per statement (at most 100)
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
      run: async () => { seen.calls += 1; const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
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

const isin = (body) => `${body}${[...Array(10).keys()].find((d) => validIsin(`${body}${d}`))}`;
const TEST_ROWS = [...Array(1000).keys()].map((i) => ({
  isin: isin(`QZB${String(i).padStart(4, '0')}AAAA`), strike: 20000 + i,
}));

function instrumentsDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE instruments (id INTEGER PRIMARY KEY, isin TEXT NOT NULL, wkn TEXT, symbol TEXT, name TEXT NOT NULL,
    type TEXT NOT NULL, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT NOT NULL, maturity TEXT, maturity_year INTEGER,
    strike REAL, segment TEXT, synthetic INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX i_isin ON instruments(isin);
  CREATE VIRTUAL TABLE instruments_fts USING fts5(name, isin, wkn, symbol, content='instruments', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
  CREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);
  INSERT INTO instruments (isin, wkn, symbol, name, type, venue, currency)
    VALUES ('DE0007164600', '716460', 'SAP', 'SAP SE O.N.', 'Share', 'Xetra', 'EUR');`);
  const add = db.prepare(`INSERT INTO instruments (isin, wkn, name, type, issuer, underlying, currency, venue, maturity,
    maturity_year, strike, segment, synthetic) VALUES (?, ?, ?, 'Knock-out', 'Mainufer Bank', 'DAX', 'EUR', 'Frankfurt',
    '2027-06-18', 2027, ?, 'Zertifikate & Hebelprodukte', 1)`);
  TEST_ROWS.forEach((r) => add.run(r.isin, r.isin.slice(5, 11), `Turbo Long DAX ${r.strike}`, r.strike));
  db.exec("INSERT INTO instruments_fts(instruments_fts) VALUES('rebuild');");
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

const HEAD = 'isin,wkn,name,type,issuer,underlying,currency,venue,maturity,strike';
const line = (r, maturity = '2027-09-17', strike = r.strike + 100) => [r.isin, r.isin.slice(5, 11),
  `"Turbo Long DAX ${strike}"`, 'Knock-out', 'Mainufer Bank', 'DAX', 'EUR', 'Frankfurt', maturity, strike].join(',');
const csv = (lines) => `${HEAD}\n${lines.join('\n')}\n`;

async function post(e, body) {
  e.INSTRUMENTS.seen.calls = 0;
  e.INSTRUMENTS.seen.batches = [];
  e.INSTRUMENTS.seen.maxParams = 0;
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/instruments', {
    method: 'POST', headers: { authorization: 'Bearer import-token', 'content-type': 'text/csv' }, body,
  }), e, { waitUntil: () => {} });
  return { status: res.status, body: await res.json(), seen: { ...e.INSTRUMENTS.seen } };
}

const search = async (e, q) => (await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/instruments/search${q}`), e)).json();

/** facet_all and facet_cube agree with the rows (the search reads only the counts) */
function countsMatch(e) {
  const db = e.INSTRUMENTS.sql;
  ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturity_year'].forEach((c) => {
    const want = db.prepare(`SELECT ${c} AS v, COUNT(*) AS n FROM instruments WHERE ${c} IS NOT NULL GROUP BY ${c}`).all()
      .map((r) => `${r.v}=${r.n}`).sort();
    const have = db.prepare('SELECT value AS v, SUM(n) AS n FROM facet_all WHERE facet = ? GROUP BY value HAVING SUM(n) <> 0').all(c)
      .map((r) => `${r.v}=${r.n}`).sort();
    assert.deepEqual(have, want, `facet_all ${c}`);
  });
  const cube = (sql) => db.prepare(sql).all().map((r) => `${r.k}=${r.n}`).sort();
  const key = "type || '|' || IFNULL(issuer,'') || '|' || IFNULL(underlying,'') || '|' || IFNULL(currency,'') || '|' || venue || '|' || IFNULL(maturity,'')";
  assert.deepEqual(
    cube(`SELECT ${key} AS k, SUM(n) AS n FROM facet_cube GROUP BY k HAVING SUM(n) <> 0`),
    cube(`SELECT ${key} AS k, COUNT(*) AS n FROM instruments GROUP BY k`),
    'facet_cube',
  );
}

test('chunks: a list in parts of at most n, in order', () => {
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunks([1, 2], 5), [[1, 2]]);
  assert.deepEqual(chunks([], 3), []);
});

test('facetTotals: the net count changes of a file, per facet value and per cube combination, zeros dropped', () => {
  const a = {
    type: 'Knock-out', issuer: 'Mainufer Bank', underlying: 'DAX', currency: 'EUR', venue: 'Frankfurt', maturity: '2027-06-18',
  };
  const b = { ...a, maturity: '2027-09-17' };
  const c = { ...a, issuer: 'Nordend Bank', maturity: '2028-03-17' };
  const { facets, cube } = facetTotals([[a, -1], [b, 1], [a, -1], [b, 1], [c, 1]]);
  // in facet order, values in the order first seen; Mainufer Bank and 2027 net to 0 and drop out
  assert.deepEqual(facets, [
    { facet: 'type', value: 'Knock-out', n: 1 },
    { facet: 'issuer', value: 'Nordend Bank', n: 1 },
    { facet: 'underlying', value: 'DAX', n: 1 },
    { facet: 'currency', value: 'EUR', n: 1 },
    { facet: 'venue', value: 'Frankfurt', n: 1 },
    { facet: 'maturity_year', value: '2028', n: 1 },
  ]);
  // one cube row per combination: type, issuer, underlying, currency, venue, maturity, maturity_year
  assert.deepEqual(cube, [
    { values: ['Knock-out', 'Mainufer Bank', 'DAX', 'EUR', 'Frankfurt', '2027-06-18', 2027], n: -2 },
    { values: ['Knock-out', 'Mainufer Bank', 'DAX', 'EUR', 'Frankfurt', '2027-09-17', 2027], n: 2 },
    { values: ['Knock-out', 'Nordend Bank', 'DAX', 'EUR', 'Frankfurt', '2028-03-17', 2028], n: 1 },
  ]);
  assert.deepEqual(facetTotals([[a, 1], [a, -1]]), { facets: [], cube: [] }, 'a row counted in and out leaves nothing');
});

test('a 500-row update file stays far under the 1,000 D1 queries per invocation, every row searchable with its new values', async () => {
  const e = env();
  const { status, body, seen } = await post(e, csv(TEST_ROWS.slice(0, 500).map((r) => line(r))));
  assert.equal(status, 200, JSON.stringify(body).slice(0, 200));
  assert.deepEqual([body.ok, body.count, body.inserted, body.updated], [true, 500, 0, 500]);
  assert.equal(body.steps.find((s) => s.step === 'verify').found, 500);
  assert.ok(seen.calls <= 30, `${seen.calls} D1 queries for 500 rows`);
  assert.ok(seen.batches.every((n) => n <= 500), `statements per batch: ${seen.batches.join(', ')}`);
  assert.ok(seen.maxParams <= 100, `${seen.maxParams} bound parameters in one statement`);
  const hit = await search(e, `?q=${TEST_ROWS[123].isin}`);
  assert.equal(hit.total, 1);
  assert.deepEqual([hit.items[0].strike, hit.items[0].maturity, hit.items[0].testData], [20223, '2027-09-17', true]);
  assert.equal((await search(e, '?q=20223')).total, 1, 'the new name is in the full-text index');
  assert.equal((await search(e, `?q=${TEST_ROWS[700].isin}`)).items[0].strike, 20700, 'rows not in the file stay');
  countsMatch(e);
});

test('1,000 updates as two files of 500 and twenty files of 50: each file bounded, counts right', async () => {
  const e = env();
  await [0, 500].reduce((p, at) => p.then(async () => {
    const { body, seen } = await post(e, csv(TEST_ROWS.slice(at, at + 500).map((r) => line(r))));
    assert.equal(body.updated, 500);
    assert.ok(seen.calls <= 30, `${seen.calls}`);
  }), Promise.resolve());
  await [...Array(20).keys()].reduce((p, k) => p.then(async () => {
    const { body, seen } = await post(e, csv(TEST_ROWS.slice(k * 50, k * 50 + 50).map((r) => line(r, '2028-03-17', r.strike + 200))));
    assert.deepEqual([body.ok, body.updated], [true, 50]);
    assert.ok(seen.calls <= 15, `${seen.calls} D1 queries for 50 rows`);
  }), Promise.resolve());
  assert.equal((await search(e, `?q=${TEST_ROWS[999].isin}`)).items[0].maturity, '2028-03-17');
  countsMatch(e);
});

test('new rows and updates in one file: inserted, in the full-text index and the counts, marked test data', async () => {
  const e = env();
  const fresh = [...Array(300).keys()].map((i) => ({ isin: isin(`QZN${String(i).padStart(4, '0')}AAAA`), strike: 30000 + i }));
  const { body, seen } = await post(e, csv([...fresh.map((r) => line(r)), ...TEST_ROWS.slice(0, 200).map((r) => line(r))]));
  assert.deepEqual([body.ok, body.count, body.inserted, body.updated], [true, 500, 300, 200]);
  assert.ok(seen.calls <= 30, `${seen.calls}`);
  const hit = await search(e, `?q=${fresh[299].isin}`);
  assert.deepEqual([hit.total, hit.items[0].strike, hit.items[0].testData], [1, 30399, true]);
  countsMatch(e);
});

test('a file with one bad ISIN check digit in the middle is refused whole, writes nothing, and the next file goes through', async () => {
  const e = env();
  const rows = TEST_ROWS.slice(0, 50).map((r) => line(r, '2028-03-17'));
  const good = TEST_ROWS[25].isin;
  rows[25] = rows[25].replace(good, `${good.slice(0, 11)}${(Number(good[11]) + 1) % 10}`);
  const refused = await post(e, csv(rows));
  assert.equal(refused.status, 400);
  assert.equal(refused.body.error, 'bad-feed');
  assert.match(refused.body.message, /^row 27: /);
  assert.equal(refused.seen.calls, 0, 'nothing read or written');
  assert.equal((await search(e, `?q=${TEST_ROWS[0].isin}`)).items[0].maturity, '2027-06-18');
  const next = await post(e, csv(TEST_ROWS.slice(50, 100).map((r) => line(r))));
  assert.deepEqual([next.status, next.body.updated], [200, 50]);
  countsMatch(e);
});
