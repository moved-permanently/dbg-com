/* order 209: the plan wiring of the Eurex "Trading Quantities" print reports: connector
   eurex-trading-report (print-report.js with the Eurex configuration), target
   eurex-trading-volumes (D1 trading_reports and trading_report_futures, the daily pages on
   dbg-eurex in en and de through the overlay with dbg-eurex's key, the overview never showing an
   older report than the newest), a refused file writing nothing; the futures route taking the
   report's figures; the showcase file built from the futures figures the Worker already read.
   D1 on node:sqlite, fetches recorded. Testdaten. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA, overlay } from '../tools/workers/dbg-edge/src/import/index.js';
import { planRows, runPlan } from '../tools/workers/dbg-edge/src/plans.js';
import { TRADING_PATHS, tradingPagePath } from '../tools/workers/dbg-edge/src/import/trading-pages.js';
import { parseTradingReport } from '../tools/workers/dbg-edge/src/import/trading-report.js';
import { futures, parseOrderBook } from '../tools/workers/dbg-edge/src/api/eurex.js';
import { futuresSeen, keepFuturesSeen } from '../tools/workers/dbg-edge/src/api/trading-figures.js';
import { showcaseTradingReport, tradingShowcase } from '../tools/workers/dbg-edge/src/import/showcase-trading.js';
import { reportParts, reportText } from './fixtures/print-report-testdaten.mjs';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true, meta: {} }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), sql: db };
}
const env = (extra = {}) => ({
  IMPORTS: d1(), ADMIN_API_KEY: 'com-key', ADMIN_API_KEY_EUREX: 'eurex-key', OVERLAY_TOKEN: 'overlay-token', ...extra,
});
function world({ existing = [] } = {}) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, auth: new Headers(init.headers || {}).get('authorization') });
    const u = new URL(url);
    if (u.host === 'main--dbg-eurex--moved-permanently.aem.page') return new Response('', { status: existing.includes(u.pathname) ? 200 : 404 });
    return new Response('{}', { status: 200 });
  };
  return { calls, fetcher };
}
const [PLAN] = planRows({
  data: [{
    plan: 'Eurex: Handelsmengen (Testdaten)', number: '9620', connector: 'eurex-trading-report', target: 'eurex-trading-volumes', source: 'drop', every: '', active: 'yes', pattern: 'sr<YYYYMMDD>.txt',
  }],
});
const bytes = (text) => new TextEncoder().encode(text);
const drop = (e, w, name, text) => runPlan(e, PLAN, 'Testdaten', new Date('2026-12-09T22:30:00Z'), {
  file: { name, bytes: bytes(text) }, fetcher: w.fetcher,
});
const doc = (e, p) => e.IMPORTS.sql.prepare('SELECT html, feed FROM docs WHERE path = ?').get(p);
const live = (w) => w.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/live/')).map((c) => c.url.split('/main').pop());

test('the plan row: a drop-only plan with the pattern, the print-report connector and the pages target', () => {
  assert.equal(PLAN.error, null);
  assert.equal(PLAN.number, 9620);
  assert.equal(PLAN.pattern, 'sr<YYYYMMDD>.txt');
});

test('a dropped report: stored in D1 (the pages\' figures, the futures per product), the day pages and the overviews in en and de published on dbg-eurex with its key', async () => {
  const e = env();
  const w = world();
  const r = await drop(e, w, 'sr20261209.txt', reportText());
  assert.equal(r.ok, true, r.error);
  assert.equal(r.summary.businessDate, '2026-12-09');
  assert.equal(r.summary.newest, '2026-12-09');
  assert.deepEqual(live(w).sort(), [
    tradingPagePath('2026-12-09', 'de'), tradingPagePath('2026-12-09', 'en'), TRADING_PATHS.de, TRADING_PATHS.en,
  ].sort());
  assert.ok(w.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/')).every((c) => c.auth === 'token eurex-key' && c.url.includes('/dbg-eurex/')));
  assert.equal(doc(e, TRADING_PATHS.en).feed, 'trading-volumes');
  assert.match(doc(e, tradingPagePath('2026-12-09', 'en')).html, /Business date: Wednesday, 9 December 2026/);
  const row = e.IMPORTS.sql.prepare('SELECT date, file, testdata FROM trading_reports').all();
  assert.deepEqual(row.map((x) => ({ ...x })), [{ date: '2026-12-09', file: 'sr20261209.txt', testdata: 0 }]);
  const fut = e.IMPORTS.sql.prepare('SELECT product, rows FROM trading_report_futures WHERE date = ? ORDER BY product').all('2026-12-09');
  assert.deepEqual(fut.map((x) => x.product), ['FDAX', 'FESX', 'FGBL']);
  assert.deepEqual(JSON.parse(fut[0].rows), [['2026-12', 1000, 4000, 250], ['2027-03', 200, 1000, 50]]);
  assert.ok(r.steps.some((s) => s.step === 'read'), 'timed steps as the other connectors');
  assert.equal(r.url, `https://eurex.goeslive.today${tradingPagePath('2026-12-09', 'en')}`, 'the run links the page on the Eurex host');
  // the overlay serves the plan's pages only
  const req = (p) => new Request(`https://eurex.goeslive.today/_overlay${p}.html`, { headers: { authorization: 'Bearer overlay-token' } });
  assert.equal((await overlay(req(TRADING_PATHS.de), e)).status, 200);
  assert.equal((await overlay(req('/ex-de/marktdaten/statistik/handelsstatistik'), e)).status, 404);
});

test('an older report never replaces the newest on the overview; its own day pages are published; the same day again replaces it', async () => {
  const e = env();
  await drop(e, world(), 'sr20261209.txt', reportText());
  const p = reportParts();
  p.title = 'Trading Quantities at 08-Dec-2026 22:14:00.01';
  const w = world();
  const r = await drop(e, w, 'sr20261208.txt', reportText(p));
  assert.equal(r.ok, true, r.error);
  assert.equal(r.summary.newest, '2026-12-09');
  assert.ok(live(w).includes(tradingPagePath('2026-12-08', 'en')));
  assert.match(doc(e, TRADING_PATHS.en).html, /Newest report: business date Wednesday, 9 December 2026/);
  assert.match(doc(e, TRADING_PATHS.en).html, /2026-12-08/, 'the older day listed');
  const again = await drop(e, world(), 'sr20261209.txt', reportText());
  assert.equal(again.ok, true);
  assert.equal(e.IMPORTS.sql.prepare('SELECT COUNT(*) AS n FROM trading_reports').get().n, 2);
});

test('a refused file writes nothing and publishes nothing: a failed check, a title date that is not the name\'s', async () => {
  const e = env();
  const w = world();
  const p = reportParts();
  p.smo[2] += 1;
  const r = await drop(e, w, 'sr20261209.txt', reportText(p));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'refused');
  assert.match(r.error, /sr20261209\.txt: section "Trading and Position Summary per Product \(Options\)"/);
  const r2 = await drop(e, w, 'sr20261210.txt', reportText());
  assert.equal(r2.ok, false);
  assert.match(r2.error, /business date/);
  assert.equal(w.calls.length, 0);
  assert.equal(e.IMPORTS.sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'trading_reports'").get().n
    ? e.IMPORTS.sql.prepare('SELECT COUNT(*) AS n FROM trading_reports').get().n : 0, 0);
  assert.equal(e.IMPORTS.sql.prepare("SELECT COUNT(*) AS n FROM docs WHERE feed = 'trading-volumes'").get().n, 0);
});

test('a path dbg-eurex already has as a page of its own is left alone (counted as exists)', async () => {
  const e = env();
  const w = world({ existing: [TRADING_PATHS.de] });
  const r = await drop(e, w, 'sr20261209.txt', reportText());
  assert.equal(r.ok, true);
  assert.ok(!live(w).includes(TRADING_PATHS.de));
  assert.equal(r.summary.exists, 1);
  assert.equal(doc(e, TRADING_PATHS.de), undefined);
});

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
function wwwFutures() {
  const reads = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    reads.push(url);
    if (url.includes('!fullOrderBook')) return new Response(fixture('eurex-fdax-fullorderbook.html'));
    if (url.includes('overallstatistics')) return new Response(fixture('eurex-fdax-overallstatistics.json'), { headers: { 'content-type': 'application/json' } });
    return new Response('', { status: 404 });
  };
  return reads;
}

test('futures: the newest report\'s figures (dated, with trades) when it is not older than the last completed trading day; www\'s otherwise; the quotes stay www\'s', async () => {
  const e = env({ TRADING_CLOCK: () => Date.parse('2026-12-10T08:00:00Z') });
  await drop(e, world(), 'sr20261209.txt', reportText());
  wwwFutures();
  const r = await futures('FDAX', e);
  assert.deepEqual(r.body.figures, {
    source: 'report', date: '2026-12-09', file: 'sr20261209.txt', testdata: false,
  });
  const dec = r.body.expiries.find((x) => x.expiry === '2026-12');
  assert.deepEqual([dec.volume, dec.openInterest, dec.trades], [1000, 4000, 250]);
  const book = parseOrderBook(fixture('eurex-fdax-fullorderbook.html'));
  assert.equal(dec.last, book.rows[0].last, 'the quote as www has it');
  const later = env({ TRADING_CLOCK: () => Date.parse('2026-12-11T08:00:00Z'), IMPORTS: e.IMPORTS });
  const r2 = await futures('FDAX', later);
  assert.deepEqual(r2.body.figures, { source: 'www' });
  assert.equal(r2.body.expiries.find((x) => x.expiry === '2026-12').volume, 17131);
});

test('the showcase file: sr<YYYYMMDD>.txt for the last completed trading day, from the futures figures the Worker read (no www read of its own), Testdaten for the rest; every check holds', async () => {
  const e = env({ TRADING_CLOCK: () => Date.parse('2026-12-10T08:00:00Z') });
  const reads = wwwFutures();
  const waits = [];
  await futures('FDAX', e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  const before = reads.length;
  const resp = await tradingShowcase(e, new Date('2026-12-10T08:00:00Z'));
  assert.equal(reads.length, before, 'no www read');
  assert.equal(resp.headers.get('x-file-name'), 'sr20261209.txt');
  const text = await resp.text();
  const r = parseTradingReport(text, { date: '2026-12-09', name: 'sr20261209.txt' });
  assert.equal(r.testdata, true);
  const fdax = r.overview.filter((x) => x.product === 'FDAX');
  assert.equal(fdax.find((x) => x.contract.startsWith('2026-12')).volume, 17131, 'www\'s public figure');
  assert.ok(/\r(?!\n)/.test(text) && /\r\n/.test(text) && /[^\r]\n/.test(text), 'all three line endings');
  // pure: a report from given figures
  const built = showcaseTradingReport({
    date: '2026-12-09',
    products: [{ product: 'FGBL', expiries: [{ expiry: '2027-03', volume: 900, openInterest: 1500, last: 128.25 }] }],
  });
  assert.equal(built.name, 'sr20261209.txt');
  // order 209b: the header printed padded, as the host's aligned lines are
  const head = built.text.split('\r').slice(0, 5);
  assert.match(head[0], /^Trading Quantities at {2,}\d{2}-[A-Z][a-z]{2}-\d{4} {2,}\d{2}:\d{2}:\d{2}\.\d{2}$/);
  assert.match(head[2], /^Calls: {2,}\d+, +Puts: {2,}\d+, +Options \(tot\.\) {2,}: {2,}\d+$/);
  assert.match(head[3], /^Futures \(tot\.\) {2,}: {2,}\d+$/);
  assert.match(head[4], /^Total of {2,}\d+ contracts in {2,}\d+ series\.$/);
  assert.equal(parseTradingReport(built.text, { date: '2026-12-09', name: built.name }).futures[0].volume, 900);
  await assert.rejects(tradingShowcase(env(), new Date('2026-12-10T08:00:00Z')), /no Eurex futures figures/);
});

test('futures_seen: figures without any volume (before a trading day starts) never replace figures with volume', async () => {
  const e = env();
  const day = 24 * 3600000;
  const at = Date.parse('2026-12-10T16:00:00Z');
  await keepFuturesSeen(e, 'FGBL', [{ expiry: '2027-03', volume: 900, openInterest: 1500, last: 128.25 }], at);
  await keepFuturesSeen(e, 'FGBL', [{ expiry: '2027-03', volume: 0, openInterest: 1510, last: 128.25 }], at + day);
  assert.equal((await futuresSeen(e))[0].expiries[0].volume, 900);
  await keepFuturesSeen(e, 'FGBL', [{ expiry: '2027-03', volume: 40, openInterest: 1520, last: 128.5 }], at + 2 * day);
  assert.equal((await futuresSeen(e))[0].expiries[0].volume, 40);
  await keepFuturesSeen(e, 'FBEU', [{ expiry: '2027-03', volume: 0, openInterest: 56, last: null }], at);
  assert.equal((await futuresSeen(e))[0].product, 'FBEU', 'a product without figures yet is kept as it comes');
});
