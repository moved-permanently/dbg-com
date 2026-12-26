import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { ftsQuery, timingHeader, warmWords } from '../tools/workers/dbg-edge/src/api/instruments.js';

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

const base = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};
const search = async (query, env = { ...base, INSTRUMENTS: d1(ROWS) }) => {
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/instruments/search${query}`), env);
  return { status: res.status, body: await res.json(), res };
};

test('ftsQuery: words as prefix terms, quotes and operators stripped, single letters exact or dropped', () => {
  assert.equal(ftsQuery('Turbo long DAX'), '"turbo"* "long"* "dax"*');
  assert.equal(ftsQuery('  münchener "rück" OR x-y '), '"münchener"* "rück"* "or"*', 'next to longer words');
  assert.equal(ftsQuery('turbo d'), '"turbo"*', 'a letter just typed does not empty the results');
  assert.equal(ftsQuery('x-y'), '"x" "y"');
  assert.equal(ftsQuery('***'), null);
});

test('no query: all instruments, real ones first, facets from the precomputed counts', async () => {
  const { status, body, res } = await search('');
  assert.equal(status, 200);
  assert.equal(body.total, 8);
  assert.equal(body.items[0].isin, 'DE0007164600');
  assert.equal(body.items[0].testData, false);
  assert.equal(body.items[4].testData, true, 'generated rows are marked as test data');
  assert.ok(body.items.every((i) => !('synthetic' in i)), 'the answer has no synthetic field (order 52)');
  assert.equal(body.meta.source,
    'Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)');
  assert.equal(body.meta.mock, true);
  assert.equal(body.facets.type['Knock-out'], 2);
  assert.equal(body.facets.venue.Frankfurt, 4);
  assert.equal(body.facets.maturityYear['2027'], 2);
  assert.equal(typeof body.meta.tookMs, 'number');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('meta.asOf is the build time of the database (INSTRUMENTS_AS_OF)', async () => {
  const env = { ...base, INSTRUMENTS: d1(ROWS), INSTRUMENTS_AS_OF: '2026-11-30T17:51:00Z' };
  assert.equal((await search('', env)).body.meta.asOf, '2026-11-30T17:51:00Z');
});

test('ISIN and WKN find the exact instrument', async () => {
  assert.deepEqual((await search('?q=DE0007164600')).body.items.map((i) => i.name), ['SAP SE O.N.']);
  assert.deepEqual((await search('?q=a0rpwh')).body.items.map((i) => i.isin), ['IE00B4L5Y983']);
});

test('words search the names (prefixes, umlauts optional)', async () => {
  assert.deepEqual((await search('?q=turbo%20dax')).body.items.map((i) => i.isin), ['QZTVXF3Q7L67', 'QZVGNGCXNL20']);
  assert.equal((await search('?q=munchener')).body.total, 1);
  assert.equal((await search('?q=siem')).body.total, 2);
});

test('filters combine as AND across facets, OR inside one; facets ignore their own filter', async () => {
  const { body } = await search('?type=Knock-out&type=Optionsschein&issuer=Mainufer%20Bank');
  assert.deepEqual(body.items.map((i) => i.isin), ['QZTVXF3Q7L67', 'QZAAAAAAAA11']);
  assert.equal(body.total, 2);
  assert.equal(body.facets.issuer['Taunus Capital'], 1, 'issuer counts ignore the issuer filter');
  assert.equal(body.facets.type['Discount-Zertifikat'], undefined, 'type counts respect the issuer filter');
  assert.equal(body.facets.type.Optionsschein, 1);
});

test('maturity range, venue and scope=eurex', async () => {
  assert.equal((await search('?maturityFrom=2027-07-01&maturityTo=2027-12-31')).body.total, 1);
  assert.equal((await search('?venue=Xetra')).body.total, 3);
  assert.deepEqual((await search('?scope=eurex')).body.items.map((i) => i.symbol), ['FDAX']);
});

test('paging and sort by maturity', async () => {
  const page = await search('?limit=2&offset=2');
  assert.deepEqual(page.body.items.map((i) => i.isin), ['IE00B4L5Y983', 'DE0008469594']);
  assert.equal(page.body.offset, 2);
  assert.equal(page.body.limit, 2);
  const sorted = await search('?sort=maturity&venue=Frankfurt');
  assert.deepEqual(sorted.body.items.map((i) => i.maturity), ['2027-06-18', '2027-12-17', '2028-03-17', null]);
});

test('bad input answers 400; a missing database answers 503', async () => {
  assert.equal((await search('?limit=1000')).status, 400);
  assert.equal((await search('?maturityFrom=yesterday')).status, 400);
  assert.equal((await search('', base)).status, 503);
});

test('cost: filter-only counts come from facet_cube; a word search runs its FTS match at most three times', async () => {
  const db = d1(ROWS);
  const seen = [];
  const { prepare } = db;
  db.prepare = (sql) => { seen.push(sql); return prepare(sql); };
  const env = { ...base, INSTRUMENTS: db };
  const filtered = await search('?type=Knock-out&underlying=DAX&maturityFrom=2027-01-01', env);
  assert.equal(filtered.body.total, 1);
  assert.equal(filtered.body.facets.underlying.DAX, 1);
  assert.equal(seen.filter((s) => /FROM instruments\b/.test(s)).length, 1, 'only the item query reads instruments');
  seen.length = 0;
  const words = await search('?q=turbo%20dax&type=Knock-out', env);
  assert.equal(words.body.total, 2);
  assert.ok(seen.join('\n').match(/MATCH/g).length <= 4, 'the FTS match runs for the items, the hit count (index only), the real hits and the first test-data hits');
  assert.ok(!/\bUNION\b/i.test(seen.join('\n')), 'no compound SELECT: D1 rejects 7 UNION terms (too many terms)');
});

test('a word search with more hits than the sample size counts a weighted sample and says so', async () => {
  const env = { ...base, INSTRUMENTS: d1(ROWS), INSTRUMENTS_SAMPLE: '1' };
  const broad = await search('?q=turbo', env);
  assert.equal(broad.status, 200);
  assert.equal(broad.body.estimated, true);
  assert.equal(broad.body.total, 2);
  assert.equal(broad.body.facets.type['Knock-out'], 2);
  assert.deepEqual(broad.body.items.map((i) => i.isin), ['QZTVXF3Q7L67', 'QZVGNGCXNL20'], 'items stay exact');
  assert.equal((await search('?q=turbo')).body.estimated, false);
});

test('sorting more hits than INSTRUMENTS_SORT_MAX answers 400 too-broad', async () => {
  const env = { ...base, INSTRUMENTS: d1(ROWS), INSTRUMENTS_SORT_MAX: '3' };
  const tooMany = await search('?sort=maturity&venue=Frankfurt', env);
  assert.equal(tooMany.status, 400);
  assert.equal(tooMany.body.error, 'too-broad');
  assert.equal((await search('?sort=name&venue=Xetra', env)).status, 200);
});

test('a facet without its own filter never counts more than the total of a sampled search', async () => {
  const rows = [ROWS[4], ROWS[5], ROWS[0], { ...ROWS[4], isin: 'QZCCCCCCCC33', wkn: 'QZCCCC', name: 'Turbo Long DAX 23.000' }];
  const env = { ...base, INSTRUMENTS: d1(rows), INSTRUMENTS_SAMPLE: '2' };
  const { body } = await search('?q=turbo', env);
  assert.equal(body.estimated, true);
  assert.equal(body.total, 3);
  assert.equal(body.facets.type['Knock-out'], 3, 'two sampled hits at weight 2 would say 4');
});

test('an overloaded database answers 503 with retry advice instead of 500', async () => {
  const fail = async () => { throw new Error('D1_ERROR: D1 DB is overloaded. Too many requests queued.'); };
  const statement = { bind: () => statement, all: fail, first: fail };
  const busy = { prepare: () => statement, batch: fail };
  const { status, body, res } = await search('', { ...base, INSTRUMENTS: busy });
  assert.equal(status, 503);
  assert.equal(body.error, 'busy');
  assert.equal(res.headers.get('retry-after'), '2');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('timingHeader: Server-Timing parts with durations rounded to 0.1 ms and descriptions', () => {
  assert.equal(
    timingHeader([{ name: 'count', dur: 812.449 }, { name: 'count-db', dur: 640 }, { name: 'cache', desc: 'miss' }]),
    'count;dur=812.4, count-db;dur=640, cache;desc="miss"',
  );
  assert.equal(timingHeader([{ name: 'items-db', dur: undefined }]), 'items-db');
  assert.equal(timingHeader([]), '');
});

test('a search answers with Server-Timing: the database time of each statement and the round trips', async () => {
  const words = await search('?q=turbo');
  const parts = Object.fromEntries(words.res.headers.get('server-timing').split(', ').map((p) => {
    const [name, ...rest] = p.split(';');
    return [name, rest.join(';')];
  }));
  ['batch', 'items-db', 'stats-db', 'total'].forEach((name) => assert.ok(name in parts, name));
  assert.ok(!('count' in parts), 'no separate hit count round trip');
  assert.equal(parts['items-db'], 'dur=1.5', 'D1 meta.duration of the statement');
  assert.match(parts.total, /^dur=\d+(\.\d)?$/);
  const isin = await search('?q=DE0007164600');
  const codes = isin.res.headers.get('server-timing');
  assert.ok(!/\bcount\b/.test(codes), 'an ISIN search has no hit count round trip');
  assert.match(codes, /items-db;dur=1\.5/);
});

test('a word search is one D1 round trip: the items and the counts in one batch', async () => {
  const db = d1(ROWS);
  let batches = 0;
  let direct = 0;
  const { prepare, batch } = db;
  db.prepare = (sql) => {
    const wrap = (st) => ({
      bind: (...a) => wrap(st.bind(...a)),
      all: () => { direct += 1; return st.all(); },
      first: () => { direct += 1; return st.first(); },
      inner: st,
    });
    return wrap(prepare(sql));
  };
  db.batch = (list) => { batches += 1; return batch(list.map((st) => st.inner)); };
  const { status, body } = await search('?q=turbo%20dax', { ...base, INSTRUMENTS: db });
  assert.equal(status, 200);
  assert.equal(body.total, 2);
  assert.equal(batches, 1);
  assert.equal(direct, 0, 'no statement outside the batch');
});

test('broad words: the counts read the first hits in id order (no scan of every hit), weighted by the exact hit count', async () => {
  const env = { ...base, INSTRUMENTS: d1(ROWS), INSTRUMENTS_SAMPLE: '1' };
  const { body } = await search('?q=dax', env);
  assert.equal(body.total, 3, 'the hit count stays exact');
  assert.equal(body.estimated, true);
  assert.deepEqual(body.facets.type, { 'Knock-out': 2, Future: 1 }, 'the real DAX future counts once, the first test-data hit stands for both');
  assert.deepEqual(body.facets.venue, { Frankfurt: 2, Eurex: 1 });
  assert.deepEqual(body.items.map((i) => i.isin), ['DE0008469594', 'QZTVXF3Q7L67', 'QZVGNGCXNL20'], 'items unchanged');
});

test('real instruments among the hits are counted exactly, only test-data ones are sampled', async () => {
  const rows = [
    { isin: 'DE0005140008', wkn: '514000', symbol: 'DBK', name: 'DEUTSCHE BANK AG NA O.N.', type: 'Share', venue: 'Xetra' },
    ...[1, 2, 3, 4, 5, 6].map((i) => ({
      isin: `QZDB${i}AAAAA${i}`, wkn: `QZDB${i}A`, name: `Turbo Long Deutsche Bank ${20 + i}`, type: 'Knock-out', issuer: 'Mainufer Bank', underlying: 'Deutsche Bank', venue: 'Frankfurt', testData: true,
    })),
  ];
  const env = { ...base, INSTRUMENTS: d1(rows), INSTRUMENTS_SAMPLE: '2' };
  const { body } = await search('?q=deutsche', env);
  assert.equal(body.total, 7);
  assert.equal(body.estimated, true);
  assert.deepEqual(body.facets.venue, { Frankfurt: 6, Xetra: 1 }, 'the one Xetra share is not weighted up');
  const xetra = await search('?q=deutsche&venue=Xetra', env);
  assert.equal(xetra.body.total, 1);
});

test('warmWords: two words a minute, every frequent word in turn', () => {
  const seen = new Set();
  for (let minute = 0; minute < 200; minute += 1) {
    const words = warmWords(new Date(minute * 60000));
    assert.equal(words.length, 2);
    words.forEach((w) => seen.add(w));
  }
  ['dax', 'siemens', 'turbo', 'call', 'commerzbank', 'gold'].forEach((w) => assert.ok(seen.has(w), w));
  assert.deepEqual(warmWords(new Date(5 * 60000)), warmWords(new Date(5 * 60000 + 59000)), 'the same within a minute');
});

test('the cron warms the search: each warm word runs the search queries, one after the other', async () => {
  const db = d1(ROWS);
  const seen = [];
  const { prepare } = db;
  db.prepare = (sql) => { seen.push(sql); return prepare(sql); };
  let pending = Promise.resolve();
  const ctx = { waitUntil: (p) => { pending = p; } };
  const env = { ...base, INSTRUMENTS: db };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"data":[]}', { headers: { 'content-type': 'application/json' } });
  try {
    worker.scheduled({ scheduledTime: Date.UTC(2026, 11, 1, 3, 0) }, env, ctx);
    await pending;
  } finally {
    globalThis.fetch = realFetch;
  }
  const warm = warmWords(new Date(Date.UTC(2026, 11, 1, 3, 0)));
  warm.forEach((w) => assert.ok(seen.some((sql) => /MATCH/.test(sql)), w));
  assert.ok(seen.filter((sql) => /MATCH/.test(sql)).length >= 2 * warm.length);
});

test('a word with few hits more than the sample reads a quarter of them (at least INSTRUMENTS_SAMPLE_MIN)', async () => {
  const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({
    isin: `QZAL${i}AAAAA${i}`, wkn: `QZAL${i}A`, name: `Turbo ${i % 2 ? 'Long' : 'Short'} Allianz ${400 + i}`, type: 'Knock-out', issuer: i < 3 ? 'Mainufer Bank' : 'Nordend Bank', underlying: 'Allianz', venue: 'Frankfurt', testData: true,
  }));
  const env = {
    ...base, INSTRUMENTS: d1(rows), INSTRUMENTS_SAMPLE: '100', INSTRUMENTS_SAMPLE_MIN: '1',
  };
  const { body } = await search('?q=allianz', env);
  assert.equal(body.total, 8);
  assert.equal(body.estimated, true, 'two of eight hits read, each counting four');
  assert.deepEqual(body.facets.issuer, { 'Mainufer Bank': 8 }, 'the first two hits are both Mainufer Bank');
});

/* the search cache (src/api/search-cache.js): a Map with the Cache API's match and put */
function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
}

const counting = (db) => {
  const calls = { batch: 0 };
  const { batch } = db;
  db.batch = (list) => { calls.batch += 1; return batch(list); };
  return calls;
};

test('an identical search within a minute is answered from the cache, not from D1', async () => {
  const db = d1(ROWS);
  const calls = counting(db);
  const env = { ...base, INSTRUMENTS: db, SEARCH_CACHE: fakeCache() };
  const first = await search('?q=turbo%20dax', env);
  const again = await search('?q=Turbo+DAX&sort=relevance&limit=20&offset=0', env);
  assert.equal(calls.batch, 1, 'one D1 batch for both');
  assert.equal(first.res.headers.get('x-search-cache'), 'miss');
  assert.equal(again.res.headers.get('x-search-cache'), 'hit');
  assert.deepEqual(again.body.items, first.body.items);
  assert.equal(again.body.total, first.body.total);
  assert.match(again.res.headers.get('server-timing'), /cache;desc="hit"/);
  assert.match(again.res.headers.get('cache-control'), /max-age=60/);
});

test('identical searches arriving together share one D1 batch', async () => {
  const db = d1(ROWS);
  const calls = counting(db);
  const env = { ...base, INSTRUMENTS: db, SEARCH_CACHE: fakeCache() };
  const answers = await Promise.all([search('?q=siemens', env), search('?q=siemens', env), search('?q=SIEMENS', env)]);
  assert.equal(calls.batch, 1);
  answers.forEach((a) => assert.equal(a.body.total, 2, 'the Siemens share and the Siemens call'));
  assert.deepEqual(answers.map((a) => a.res.headers.get('x-search-cache')).sort(), ['miss', 'shared', 'shared']);
});

test('ISIN searches and failed answers are not cached; a busy database is not remembered', async () => {
  const db = d1(ROWS);
  const calls = counting(db);
  const cache = fakeCache();
  const env = { ...base, INSTRUMENTS: db, SEARCH_CACHE: cache };
  await search('?q=DE0007164600', env);
  await search('?q=DE0007164600', env);
  assert.equal(calls.batch, 2);
  assert.equal((await search('?q=DE0007164600', env)).res.headers.get('x-search-cache'), 'bypass');
  assert.equal((await search('?limit=abc', env)).status, 400);
  const fail = async () => { throw new Error('D1_ERROR: D1 DB is overloaded. Too many requests queued.'); };
  const statement = { bind: () => statement, all: fail, first: fail };
  const busyEnv = { ...base, INSTRUMENTS: { prepare: () => statement, batch: fail }, SEARCH_CACHE: cache };
  assert.equal((await search('?q=bayer', busyEnv)).status, 503);
  assert.equal((await search('?q=bayer', env)).status, 200, 'the 503 was not cached');
  assert.ok(![...cache.store.keys()].some((k) => /DE0007164600/.test(k)));
});

test('after an import the cached searches are skipped (new version), so new rows show at once', async () => {
  const { searchChanged } = await import('../tools/workers/dbg-edge/src/api/search-cache.js');
  const db = d1(ROWS);
  const calls = counting(db);
  const env = { ...base, INSTRUMENTS: db, SEARCH_CACHE: fakeCache() };
  await search('?q=dax', env);
  await search('?q=dax', env);
  assert.equal(calls.batch, 1);
  await searchChanged(env);
  const after = await search('?q=dax', env);
  assert.equal(after.res.headers.get('x-search-cache'), 'miss');
  assert.equal(calls.batch, 2);
});

test('a missed search answers before the cache has stored it (the store runs in waitUntil)', async () => {
  let released = false;
  const slow = new Promise((r) => { setTimeout(() => { released = true; r(); }, 300); });
  const cache = fakeCache();
  const { put } = cache;
  cache.put = async (req, res) => { await slow; return put(req, res); };
  const waits = [];
  const env = { ...base, INSTRUMENTS: d1(ROWS), SEARCH_CACHE: cache };
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/instruments/search?q=bonus'), env, { waitUntil: (p) => waits.push(p) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-search-cache'), 'miss');
  assert.equal(released, false, 'answered while the store was still running');
  assert.equal(waits.length, 2, 'the search and its store were handed to waitUntil');
  await Promise.all(waits);
  assert.equal(cache.store.size, 1);
});
