import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { planRows, xetraLink, parseXetra } from '../tools/workers/dbg-edge/src/plans.js';

// Cloudflare D1 on node:sqlite, as in the instrument import tests.
function wrap(db) {
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
  });
  return {
    prepare: (sql) => statement(sql),
    batch: async (list) => Promise.all(list.map((s) => s.all())),
    sql: db,
  };
}

function instrumentsDb(extra = '') {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE instruments (id INTEGER PRIMARY KEY, isin TEXT NOT NULL, wkn TEXT, symbol TEXT, name TEXT NOT NULL,
    type TEXT NOT NULL, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT NOT NULL, maturity TEXT, maturity_year INTEGER,
    strike REAL, segment TEXT, synthetic INTEGER NOT NULL DEFAULT 0);
  CREATE VIRTUAL TABLE instruments_fts USING fts5(name, isin, wkn, symbol, content='instruments', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
  CREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);
  INSERT INTO instruments (isin, wkn, symbol, name, type, venue, currency, segment)
    VALUES ('DE0007164600', '716460', 'SAP', 'SAP SE O.N.', 'Share', 'Xetra', 'EUR', 'DAX'),
           ('DE0007236101', '723610', 'SIE', 'SIEMENS AG NA O.N.', 'Share', 'Xetra', 'EUR', 'DAX'),
           ('DE000A1EWWW0', 'A1EWWW', 'ADS', 'ADIDAS AG NA O.N.', 'Share', 'Xetra', 'EUR', 'DAX'),
           ('QZ000000AAA1', 'Z00000', NULL, 'Turbo Demo', 'Knock-out', 'Frankfurt', 'EUR', NULL);
  UPDATE instruments SET synthetic = 1 WHERE venue = 'Frankfurt'; -- the column marks generated test rows
  ${extra}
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
  ...extra,
});

const PLANS = 'https://main--dbg-com--moved-permanently.aem.page/import-plans.json';
const SCHEDULE = 'https://main--dbg-com--moved-permanently.aem.page/schedule.json';
const QUERY_INDEX = 'https://main--dbg-com--moved-permanently.aem.live/query-index.json';
const DOWNLOADS = 'https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Tradable-Instruments-Xetra/Downloads';
const BLOB = '/resource/blob/1528/0123456789abcdef0123456789abcdef/data/t7-xetr-allTradableInstruments.csv';
const CSV_URL = `https://www.cashmarket.deutsche-boerse.com${BLOB}`;

// The columns of Deutsche Börse's "All tradable instruments" list that the import reads (the real
// file has 153), in a different order than in the file: the parser goes by the header names.
const HEAD = ['Product Status', 'Instrument Status', 'Instrument', 'ISIN', 'WKN', 'Mnemonic', 'Instrument Type',
  'Settlement Currency', 'Product Assignment Group Description', 'Tick Size 1'];
const xetraCsv = (rows, date = '30.11.2026') => [
  'Market:;XETR',
  `Date Last Update:;${date}`,
  HEAD.join(';'),
  ...rows.map((r) => HEAD.map((h) => r[h] ?? '').join(';')),
].join('\n');
const row = (isin, wkn, symbol, name, type = 'CS', segment = 'DAX', status = 'Active') => ({
  'Product Status': 'Active',
  'Instrument Status': status,
  Instrument: name,
  ISIN: isin,
  WKN: wkn,
  Mnemonic: symbol,
  'Instrument Type': type,
  'Settlement Currency': 'EUR',
  'Product Assignment Group Description': segment,
  'Tick Size 1': '0.001',
});
const FILE = xetraCsv([
  row('DE0007164600', '000716460', 'SAP', 'SAP SE O.N.'),
  row('DE0007236101', '000723610', 'SIE', 'SIEMENS AG NA O.N. (NEU)'),
  row('DE0005933931', '000593393', 'EXS1', 'ISHARES CORE DAX UCITS ETF (DE)', 'ETF', 'ISHARES'),
  row('DE0008404005', '000840400', 'ALV', 'ALLIANZ SE NA O.N.', 'CS', 'DAX', 'Inactive'),
]);

/** The plans sheet answers `plans`; the Downloads page links the CSV, which answers `file`. */
function withFetch(plans, { file = FILE, page = `<a href="${BLOB}">CSV</a>`, csvStatus = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, method: init.method || 'GET' });
    if (url === PLANS) return Response.json({ total: plans.length, data: plans });
    if (url === SCHEDULE) return new Response('', { status: 404 });
    if (url.startsWith(QUERY_INDEX)) return Response.json({ data: [] });
    if (url === DOWNLOADS) return new Response(page, { headers: { 'content-type': 'text/html' } });
    if (url === CSV_URL) return new Response(file, { status: csvStatus, headers: { 'content-type': 'text/csv' } });
    return new Response('unexpected', { status: 500 });
  };
  return calls;
}

const cron = async (e, at) => {
  const waits = [];
  await worker.scheduled({ scheduledTime: Date.parse(at), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
};
// cron runs on the next full minute from now, so states that compare with the clock stay right
const T0 = Math.ceil(Date.now() / 60000) * 60000 + 60000;
const at = (minutes) => new Date(T0 + minutes * 60000).toISOString();
const auth = { authorization: 'Bearer import-token' };
const call = (e, path, { method = 'GET', headers = auth } = {}) => worker.fetch(
  new Request(`https://deutsche-boerse.goeslive.today${path}`, { method, headers }),
  e,
);
const search = async (e, query) => (await call(e, `/api/instruments/search${query}`, { headers: {} })).json();
const XETRA_PLAN = {
  Plan: 'Xetra instruments', Feed: 'xetra-instruments', Every: '24h', Active: 'yes',
};

test('planRows: name, feed, interval and active per row, any header spelling; bad rows say why', () => {
  const rows = planRows({
    data: [
      XETRA_PLAN,
      { plan: 'Xetra hourly', feed: 'xetra-instruments', every: '60m', active: 'ja' },
      { plan: 'EQS announcements', feed: 'eqs-sftp', every: '5m', active: 'no' },
      { plan: 'Too often', feed: 'xetra-instruments', every: '1m', active: 'yes' },
      { plan: 'No interval', feed: 'xetra-instruments', every: 'daily', active: 'x' },
      { plan: '', feed: '', every: '', active: '' },
    ],
  });
  assert.equal(rows.length, 5, 'empty rows are left out');
  assert.deepEqual(rows[0], {
    plan: 'Xetra instruments', feed: 'xetra-instruments', every: '24h', everyMs: 86400000, active: true, error: null,
  });
  assert.equal(rows[1].everyMs, 3600000);
  assert.equal(rows[1].active, true);
  assert.equal(rows[2].active, false);
  assert.match(rows[2].error, /unknown feed/);
  assert.match(rows[3].error, /at least 15m/);
  assert.match(rows[4].error, /every/);
  assert.equal(rows[4].active, true);
});

test('xetraLink: the current CSV link of the Downloads page (its path changes with the file)', () => {
  assert.equal(xetraLink(`<li><a href="${BLOB}" title="x">All tradable instruments</a></li>`), CSV_URL);
  assert.equal(xetraLink('<a href="/other.csv">x</a>'), null);
});

test('parseXetra: active instruments by header name, mapped as the search database build maps them', () => {
  const { date, rows } = parseXetra(FILE);
  assert.equal(date, '2026-11-30');
  assert.equal(rows.length, 3, 'inactive instruments are left out');
  assert.deepEqual(rows[0], {
    isin: 'DE0007164600',
    wkn: '716460',
    symbol: 'SAP',
    name: 'SAP SE O.N.',
    type: 'Share',
    issuer: null,
    underlying: null,
    currency: 'EUR',
    venue: 'Xetra',
    maturity: null,
    strike: null,
    segment: 'DAX',
    testData: false,
  });
  assert.equal(rows[2].type, 'ETF');
  assert.equal(rows[2].issuer, 'iShares', 'ETF issuer from the first word of the name');
  assert.throws(() => parseXetra('Market:;XETR\nDate Last Update:;30.11.2026\nISIN;Name\n'), /columns/);
});

test('an active plan runs on the cron: new, changed and removed instruments reach the product search', async () => {
  const e = env();
  const calls = withFetch([XETRA_PLAN]);
  const before = await search(e, '?venue=Xetra');
  assert.equal(before.total, 3);
  await cron(e, at(0));
  assert.ok(calls.some((c) => c.url === CSV_URL), 'the CSV comes from the link on the Downloads page');
  assert.equal((await search(e, '?q=DE0005933931')).total, 1, 'new ETF is searchable');
  const etf = (await search(e, '?q=DE0005933931')).items[0];
  assert.equal(etf.testData, false, 'rows from the exchange list are real');
  assert.equal((await search(e, '?q=DE0007236101')).items[0].name, 'SIEMENS AG NA O.N. (NEU)');
  assert.ok((await search(e, '?q=neu&venue=Xetra')).items.some((i) => i.isin === 'DE0007236101'), 'new name in the index');
  assert.equal((await search(e, '?q=DE000A1EWWW0')).total, 0, 'an instrument no longer on the list is removed');
  assert.equal((await search(e, '?q=ADIDAS')).total, 0, 'and left the full-text index');
  const after = await search(e, '?venue=Xetra');
  assert.equal(after.total, 3, 'one in, one out');
  assert.equal(after.facets.type.ETF, 1);
  assert.equal(after.facets.type.Share, 2);
  assert.equal((await search(e, '?q=QZ000000AAA1')).total, 1, 'demo feed rows are not touched');
  const runs = await (await call(e, '/api/import/runs')).json();
  assert.equal(runs.items[0].feed, 'xetra');
  assert.equal(runs.items[0].ok, true);
  assert.deepEqual(runs.items[0].steps.map((s) => s.step), ['source', 'parse', 'compare', 'store', 'verify']);
  assert.match(runs.items[0].title, /30\.11\.2026/);
  const plans = await (await call(e, '/api/import/plans')).json();
  assert.equal(plans.items[0].plan, 'Xetra instruments');
  assert.equal(plans.items[0].state, 'waiting');
  assert.equal(plans.items[0].nextAt, at(24 * 60));
  assert.deepEqual(plans.items[0].lastRun.summary, {
    fileDate: '2026-11-30', checked: 3, added: 1, changed: 1, removed: 1,
  });
  const fetches = calls.length;
  await cron(e, at(1));
  assert.equal(calls.filter((c) => c.url === CSV_URL).length, 1, 'not due again within its interval');
  assert.ok(calls.length > fetches, 'the sheet is read every minute');
});

test('a file that would change too much is refused and writes nothing; inactive and bad plans do not run', async () => {
  const many = Array.from({ length: 60 }, (_, i) => `('XX00000000${String(i).padStart(2, '0')}', NULL, NULL,
    'Old ${i}', 'Share', 'Xetra', 'EUR')`).join(',\n');
  const e = env({
    INSTRUMENTS: instrumentsDb(`INSERT INTO instruments (isin, wkn, symbol, name, type, venue, currency) VALUES ${many};`),
  });
  const calls = withFetch([
    XETRA_PLAN,
    { plan: 'Off', feed: 'xetra-instruments', every: '1h', active: 'no' },
    { plan: 'Bad', feed: 'eqs-sftp', every: '1h', active: 'yes' },
  ]);
  const before = await search(e, '?venue=Xetra');
  await cron(e, at(0));
  assert.equal(calls.filter((c) => c.url === CSV_URL).length, 1, 'only the active, valid plan ran');
  assert.equal((await search(e, '?venue=Xetra')).total, before.total, 'nothing written');
  const runs = await (await call(e, '/api/import/runs')).json();
  assert.equal(runs.items[0].ok, false);
  const plans = await (await call(e, '/api/import/plans')).json();
  assert.match(plans.items[0].lastRun.error, /would remove or change 62 of 63/);
  assert.deepEqual(plans.items.map((p) => p.state), ['waiting', 'inactive', 'invalid']);
});

test('POST /api/import/plans/run runs a plan now; the plan routes need the sign-in or token', async () => {
  const e = env();
  const calls = withFetch([XETRA_PLAN], { csvStatus: 503 });
  assert.equal((await call(e, '/api/import/plans', { headers: {} })).status, 401);
  assert.equal((await call(e, '/api/import/plans/run?plan=Xetra%20instruments', { method: 'POST', headers: {} })).status, 401);
  assert.equal((await call(e, '/api/import/plans/run?plan=Nope', { method: 'POST' })).status, 404);
  const failed = await call(e, '/api/import/plans/run?plan=Xetra%20instruments', { method: 'POST' });
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /503/);
  withFetch([XETRA_PLAN]);
  const res = await call(e, '/api/import/plans/run?plan=Xetra%20instruments', { method: 'POST' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.summary.added, 1);
  assert.equal(body.url, 'https://deutsche-boerse.goeslive.today/dbg-de/produktsuche?q=DE0005933931');
  assert.ok(calls.length > 0);
});

test('one ISIN on several Xetra lines (one per currency) is compared per line; a damaged copy heals', async () => {
  // as in the real list: IE000JTHNWF0 trades on four lines; here three, and the database holds the
  // EUR line twice (a damaged copy) while the GBP line is missing
  const lines = [['PCL0', 'EUR'], ['PCL1', 'USD'], ['PCL2', 'GBP']];
  const e = env({
    INSTRUMENTS: instrumentsDb(`INSERT INTO instruments (isin, wkn, symbol, name, type, venue, currency, segment)
      VALUES ('IE000JTHNWF0', 'A3DN8D', 'PCL0', 'ETF LINE', 'ETF', 'Xetra', 'EUR', 'ETF'),
             ('IE000JTHNWF0', 'A3DN8D', 'PCL1', 'ETF LINE', 'ETF', 'Xetra', 'USD', 'ETF'),
             ('IE000JTHNWF0', 'A3DN8D', 'PCL0', 'ETF LINE', 'ETF', 'Xetra', 'EUR', 'ETF');`),
  });
  const file = xetraCsv([
    row('DE0007164600', '000716460', 'SAP', 'SAP SE O.N.'),
    row('DE0007236101', '000723610', 'SIE', 'SIEMENS AG NA O.N.'),
    row('DE000A1EWWW0', '000A1EWWW', 'ADS', 'ADIDAS AG NA O.N.'),
    ...lines.map(([symbol, currency]) => ({
      ...row('IE000JTHNWF0', '000A3DN8D', symbol, 'ETF LINE', 'ETF', 'ETF'), 'Settlement Currency': currency,
    })),
  ]);
  withFetch([XETRA_PLAN], { file });
  const res = await call(e, '/api/import/plans/run?plan=Xetra%20instruments', { method: 'POST' });
  const body = await res.json();
  assert.equal(res.status, 200, body.error);
  assert.deepEqual(body.summary, {
    fileDate: '2026-11-30', checked: 6, added: 1, changed: 0, removed: 1,
  });
  const found = await search(e, '?q=IE000JTHNWF0');
  assert.deepEqual(found.items.map((i) => `${i.symbol} ${i.currency}`).sort(), ['PCL0 EUR', 'PCL1 USD', 'PCL2 GBP']);
  const again = await (await call(e, '/api/import/plans/run?plan=Xetra%20instruments', { method: 'POST' })).json();
  assert.deepEqual(again.summary, {
    fileDate: '2026-11-30', checked: 6, added: 0, changed: 0, removed: 0,
  }, 'a second run finds nothing to do');
  assert.equal(again.ok, true);
});
