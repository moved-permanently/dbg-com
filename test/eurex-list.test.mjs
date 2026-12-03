/* order 161: the Eurex product list plan: www.eurex.com/ex-en/markets/productSearch links productlist.csv (its path changes); the CSV connector reads it (';', UTF-8 with BOM, CRLF, quoted fields); the target eurex-products maps it onto the product search's Eurex rows with the Xetra plan's guard (refuse a file that would change more than a tenth). Every product here is invented ("Testdaten"); the header is the public file's. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { runPlan, planRows } from '../tools/workers/dbg-edge/src/plans.js';
import { eurexRows, eurexChanges } from '../tools/workers/dbg-edge/src/import/eurex-list.js';
import { validIsin } from '../tools/workers/dbg-edge/src/import/instruments.js';

const HEADER = 'PRODUCT_ID;PRODUCT_TYPE;PRODUCT_TYPE_FLAG;PRODUCT_NAME;PRODUCT_GROUP;CURRENCY;PRODUCT_ISIN;UNDERLYING_ISIN;SHARE_ISIN;BLOOMBERG_CODE;BLOOMBERG_UL_CODE;REUTERS_CODE;REUTERS_UL_CODE;START_TRADING;END_TRADING;START_BLOCK_TRADING;END_BLOCK_TRADING;LAST_TRADING_DAY;LAST_TRADING_DAY_SETTLEMENT_UNTIL;CONTRACT_SIZE;MIN_PRICE_CHANGE;MIN_PRICE_CHANGE_TES;PREMIUM_THRESHOLD_I;MIN_PRICE_CHANGE_ABOVE_THRESHOLD;PREMIUM_THRESHOLD_II;MIN_PRICE_CHANGE_ABOVE_THRESHOLD_II;CONTRACT_VALUE;POSITION_LIMIT;COUNTRY_CODE;GROUP_ID;CASH_MARKET_ID;SETTLEMENT_TYPE;EXERCISE_STYLE;BLOCK _TRADE_MINIMUM_SIZE;TES_THRESHOLD;BLOCK _TRADE_MINIMUM_SIZE_ABOVE_TES_THRESHOLD;BLOCK _TRADE_MINIMUM_SIZE_ENLIGHT;ENLIGHT_THRESHOLD;BLOCK _TRADE_MINIMUM_SIZE_ABOVE_ENLIGHT_THRESHOLD;TSL_SYMBOL;PRE_TRADING;END_OF_DAY;INTR_EXPIRY_TES_OFF;Clearing_On;Clearing_EOD';
/** an invented ISIN with a valid check digit */
const isin = (n) => {
  const body = `QZ${String(n).padStart(9, '0')}`;
  const d = [...Array(10).keys()].find((c) => validIsin(`${body}${c}`));
  return `${body}${d}`;
};
const product = (n, {
  flag = n % 3 ? 'F' : 'O', name = `Testdaten Produkt ${n}`, group = n % 3 ? 'INDEX FUTURES' : 'INDEX OPTIONS', currency = 'EUR',
} = {}) => [`TD${n}`, flag === 'F' ? 'FINX' : 'OINX', flag, name, group, currency, isin(n), isin(9000 + n), ...Array(37).fill('')].join(';');
const csv = (lines) => new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(`${[HEADER, ...lines].join('\r\n')}\r\n`)]);
const FILE_100 = Array.from({ length: 100 }, (_, i) => product(i + 1));

const PLAN = planRows({
  data: [{
    plan: 'Eurex: Produktliste', number: '501', connector: 'csv', target: 'eurex-products',
    columns: 'PRODUCT_ID=symbol; PRODUCT_ISIN=isin; PRODUCT_NAME=name; PRODUCT_TYPE_FLAG=type; CURRENCY=currency; PRODUCT_GROUP=segment',
    source: 'https://www.eurex.com/ex-en/markets/productSearch', link: 'productlist.csv', every: '1d', active: 'yes',
  }],
})[0];

test('eurexRows: F and O as Future and Option, groups written as today\'s segments, issuer Eurex, venue Eurex; a bad row refuses the file', () => {
  const rows = eurexRows([
    { symbol: 'TD1', isin: isin(1), name: 'Testdaten DAX® Futures', type: 'F', currency: 'EUR', segment: 'INDEX FUTURES' },
    { symbol: 'TD3', isin: isin(3), name: 'Testdaten Optionen', type: 'O', currency: 'USD', segment: 'EXTF-OPTIONS' },
  ]);
  assert.deepEqual(rows[0], {
    isin: isin(1), wkn: null, symbol: 'TD1', name: 'Testdaten DAX® Futures', type: 'Future', issuer: 'Eurex', underlying: null, currency: 'EUR', venue: 'Eurex', maturity: null, strike: null, segment: 'Index Futures', testData: false,
  });
  assert.deepEqual([rows[1].type, rows[1].segment, rows[1].currency], ['Option', 'Extf-Options', 'USD']);
  assert.throws(() => eurexRows([{ symbol: 'X', isin: isin(1), name: 'n', type: 'Z', currency: 'EUR', segment: 's' }]), (e) => e.status === 400 && /row 2: type Z is neither F nor O/.test(e.message));
  assert.throws(() => eurexRows([{ symbol: 'X', isin: 'DE0000000001', name: 'n', type: 'F', currency: 'EUR', segment: 's' }]), /row 2: DE0000000001 is no valid ISIN/);
  const one = { symbol: 'X', isin: isin(1), name: 'n', type: 'F', currency: 'EUR', segment: 's' };
  assert.throws(() => eurexRows([one, one]), /row 3: QZ.* X appears twice/);
});

const stored = (r, over = {}) => ({ id: r.n, ...eurexRows([{ symbol: `TD${r.n}`, isin: isin(r.n), name: `Future on TESTDATEN ${r.n}`, type: r.n % 3 ? 'F' : 'O', currency: 'EUR', segment: r.n % 3 ? 'INDEX FUTURES' : 'INDEX OPTIONS' }])[0], underlying: `TESTDATEN INDEX ${r.n}`, ...over });

test('eurexChanges: added, changed, removed; without a baseline (the first run) other names and groups are adopted, not counted; with one every change counts', () => {
  const file = eurexRows(Array.from({ length: 10 }, (_, i) => ({
    symbol: `TD${i + 1}`, isin: isin(i + 1), name: `Testdaten Produkt ${i + 1}`, type: (i + 1) % 3 ? 'F' : 'O', currency: 'EUR', segment: (i + 1) % 3 ? 'INDEX FUTURES' : 'INDEX OPTIONS',
  })));
  const existing = Array.from({ length: 9 }, (_, i) => stored({ n: i + 1 }));
  existing.push(stored({ n: 77 }));
  const first = eurexChanges(file, existing, null);
  assert.deepEqual([first.added.length, first.changed.length, first.removed.length, first.adopted, first.counted], [1, 9, 1, 9, 1]);
  assert.equal(first.changed[0][1].underlying, 'TESTDATEN INDEX 1', 'the underlying name is kept from the stored row');
  const baseline = Object.fromEntries(file.map((r) => [`${r.isin} ${r.symbol}`, [r.name, r.type, r.currency, r.segment]]));
  const renamed = file.map((r, i) => (i < 3 ? { ...r, name: `${r.name} neu` } : r));
  const next = eurexChanges(renamed, existing, baseline);
  assert.equal(next.counted, 3 + 1 + 9 - 9, 'three renamed against the last file and one removed; the stored rows still have the old names, but those were accepted');
  assert.equal(next.limit, 50);
});

/* D1 on node:sqlite (as in test/dbg-edge-plans.test.mjs) */
function wrap(db) {
  const statement = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return {
    prepare: (sql) => statement(sql),
    // every statement read (node:sqlite runs writes through all() as well), as the plan tests do
    batch: async (list) => Promise.all(list.map((s) => s.all())),
    sql: db,
  };
}
function instrumentsDb(n = 100) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE instruments (id INTEGER PRIMARY KEY, isin TEXT NOT NULL, wkn TEXT, symbol TEXT, name TEXT NOT NULL,
    type TEXT NOT NULL, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT NOT NULL, maturity TEXT, maturity_year INTEGER,
    strike REAL, segment TEXT, synthetic INTEGER NOT NULL DEFAULT 0);
  CREATE VIRTUAL TABLE instruments_fts USING fts5(name, isin, wkn, symbol, content='instruments', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
  CREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);
  CREATE TABLE facet_cube (type TEXT, issuer TEXT, underlying TEXT, currency TEXT, venue TEXT, maturity TEXT, maturity_year INTEGER, n INTEGER);`);
  const ins = db.prepare(`INSERT INTO instruments (isin, symbol, name, type, issuer, underlying, currency, venue, segment, synthetic)
    VALUES (?, ?, ?, ?, 'Eurex', ?, 'EUR', 'Eurex', ?, 0)`);
  for (let i = 1; i <= n; i += 1) ins.run(isin(i), `TD${i}`, `Future on TESTDATEN ${i}`, i % 3 ? 'Future' : 'Option', `TESTDATEN INDEX ${i}`, i % 3 ? 'Index Futures' : 'Index Options');
  db.prepare("INSERT INTO instruments (isin, symbol, name, type, venue, currency, synthetic) VALUES (?, 'SAP', 'SAP SE O.N.', 'Share', 'Xetra', 'EUR', 0)").run('DE0007164600');
  db.exec("INSERT INTO instruments_fts(instruments_fts) VALUES('rebuild')");
  return wrap(db);
}
function importsDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  return wrap(db);
}
const PAGE = '<html><a href="/resource/blob/9999/abcdef0123/data/productlist.csv" class="dbx-link">Export</a></html>';
function www(fileBytes, { status = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const headers = new Headers(init.headers || (typeof req === 'string' ? {} : req.headers));
    calls.push({ url, ua: headers.get('user-agent') });
    if (url === 'https://www.eurex.com/ex-en/markets/productSearch') return new Response(PAGE, { status });
    if (url === 'https://www.eurex.com/resource/blob/9999/abcdef0123/data/productlist.csv') return new Response(fileBytes, { headers: { 'content-type': 'text/csv' } });
    return new Response('', { status: 404 });
  };
  return calls;
}
const env = () => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  INSTRUMENTS: instrumentsDb(), IMPORTS: importsDb(),
});

test('the Eurex plan: the link on productSearch, the CSV with a browser\'s agent, all products into the Eurex rows (names from the file, underlyings kept), searchable; the source named', async () => {
  const e = env();
  const lines = [...FILE_100, product(101, { name: 'Testdaten "Neu"; ®-Future' }).replace('Testdaten "Neu"; ®-Future', '"Testdaten ""Neu""; ®-Future"')];
  const calls = www(csv(lines));
  const r = await runPlan(e, PLAN, 'test', new Date('2026-12-03T06:00:00Z'));
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(calls.map((c) => c.url), ['https://www.eurex.com/ex-en/markets/productSearch', 'https://www.eurex.com/resource/blob/9999/abcdef0123/data/productlist.csv'], 'www twice: the page, then the file; nothing else');
  assert.ok(calls.every((c) => /Mozilla\/5\.0/.test(c.ua)), 'a browser\'s agent');
  assert.deepEqual(r.steps.map((s) => s.step), ['source', 'read', 'map', 'compare', 'store', 'verify']);
  assert.deepEqual([r.steps[1].encoding, r.steps[1].delimiter, r.steps[1].records], ['utf-8-bom', ';', 101]);
  assert.deepEqual([r.summary.checked, r.summary.added, r.summary.changed, r.summary.removed, r.summary.adopted], [101, 1, 100, 0, 100]);
  assert.match(r.summary.source, /www\.eurex\.com.*productlist\.csv/);
  assert.match(r.title, /Eurex-Produktliste \(www\.eurex\.com\): 101 geprüft, 1 neu, 100 geändert, 0 entfernt/);
  const db = e.INSTRUMENTS.sql;
  assert.equal(db.prepare("SELECT count(*) AS n FROM instruments WHERE venue = 'Eurex'").get().n, 101);
  assert.deepEqual({ ...db.prepare('SELECT name, underlying, segment FROM instruments WHERE symbol = ?').get('TD1') }, { name: 'Testdaten Produkt 1', underlying: 'TESTDATEN INDEX 1', segment: 'Index Futures' });
  assert.equal(db.prepare('SELECT name FROM instruments WHERE symbol = ?').get('TD101').name, 'Testdaten "Neu"; ®-Future');
  assert.equal(db.prepare("SELECT count(*) AS n FROM instruments WHERE venue = 'Xetra'").get().n, 1, 'other rows untouched');
  assert.equal(r.steps.find((s) => s.step === 'verify').found, true);
});

test('the Eurex plan: a later file changing more than a tenth is refused and writes nothing; a 403 stops the run before the file is read', async () => {
  const e = env();
  www(csv(FILE_100));
  assert.equal((await runPlan(e, PLAN, 'test')).ok, true);
  const renamed = FILE_100.map((l, i) => (i < 60 ? l.replace(`Testdaten Produkt ${i + 1}`, `Testdaten Umbenannt ${i + 1}`) : l));
  www(csv(renamed));
  const r = await runPlan(e, PLAN, 'test');
  assert.equal(r.ok, false);
  assert.match(r.error, /would remove or change 60 of 100 Eurex products \(at most 50 per run\); nothing was written/);
  assert.equal(e.INSTRUMENTS.sql.prepare('SELECT name FROM instruments WHERE symbol = ?').get('TD1').name, 'Testdaten Produkt 1');
  const calls = www(csv(FILE_100), { status: 403 });
  const stopped = await runPlan(e, PLAN, 'test');
  assert.equal(stopped.ok, false);
  assert.match(stopped.error, /www\.eurex\.com answered 403: stopped/);
  assert.equal(calls.length, 1, 'the file was not asked for');
});

test('runPlans: a minute with the Eurex plan counts the instrument database\'s calls in its subrequests too', async () => {
  const { runPlans } = await import('../tools/workers/dbg-edge/src/plans.js');
  const e = env();
  // D1 counts a batch as one call: the statements run inside it are not counted again
  const counted = { n: 0, inBatch: false };
  const tick = () => { if (!counted.inBatch) counted.n += 1; };
  const countingDb = (db) => ({
    ...db,
    prepare: (sql) => {
      const wrapSt = (st) => ({
        ...st, bind: (...a) => wrapSt(st.bind(...a)), all: () => { tick(); return st.all(); }, first: () => { tick(); return st.first(); }, run: () => { tick(); return st.run(); },
      });
      return wrapSt(db.prepare(sql));
    },
    batch: async (list) => {
      tick();
      counted.inBatch = true;
      try {
        return await db.batch(list);
      } finally {
        counted.inBatch = false;
      }
    },
  });
  e.INSTRUMENTS = countingDb(e.INSTRUMENTS);
  const calls = www(csv(FILE_100));
  const sheet = [{ plan: 'Eurex: Produktliste', number: '501', connector: 'csv', target: 'eurex-products', columns: 'PRODUCT_ID=symbol; PRODUCT_ISIN=isin; PRODUCT_NAME=name; PRODUCT_TYPE_FLAG=type; CURRENCY=currency; PRODUCT_GROUP=segment', source: 'https://www.eurex.com/ex-en/markets/productSearch', link: 'productlist.csv', every: '1d', active: 'yes' }];
  const inner = globalThis.fetch;
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('/import-plans.json')) { calls.push({ url }); return Response.json({ data: sheet }); }
    return inner(req, init);
  };
  const done = await runPlans(e, new Date('2026-12-03T06:00:00Z'));
  assert.equal(done.length, 1);
  assert.equal(done[0].ok, true, done[0].error);
  const minute = e.IMPORTS.sql.prepare('SELECT subrequests FROM plan_minutes').get();
  assert.ok(counted.n >= 3, `${counted.n} instrument database calls`);
  // plus at least 4 of the import database: the last runs, the claims, the run's record, the figures
  assert.ok(minute.subrequests >= calls.length + counted.n + 4, `${minute.subrequests} counted, ${calls.length} fetches and ${counted.n} instrument calls and 4 import calls at least`);
});
