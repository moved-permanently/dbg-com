/* order 209: the daily trading-volume pages of dbg-eurex (en, de) from an imported "Trading
   Quantities" report, the last completed trading day, and the futures-prices source rule (the
   report's volume, open interest and trades per contract month where it is the newest and not
   older than the last completed trading day, else www's). Testdaten. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lastCompletedTradingDay, isTradingDay } from '../tools/workers/dbg-edge/src/api/trading-days.js';
import {
  TRADING_PATHS, tradingPagePath, tradingVolumeKind, tradingDayPage, tradingOverviewPage,
} from '../tools/workers/dbg-edge/src/import/trading-pages.js';
import { parseTradingReport, tradingSummary } from '../tools/workers/dbg-edge/src/import/trading-report.js';
import { reportFigures } from '../tools/workers/dbg-edge/src/api/eurex.js';
import { publishable, siteOf } from '../tools/workers/dbg-edge/src/import/publish.js';
import { reportText } from './fixtures/print-report-testdaten.mjs';

test('isTradingDay and lastCompletedTradingDay: weekdays without the exchange holidays; a day is completed at 22:00 in Frankfurt', () => {
  assert.equal(isTradingDay('2026-12-09'), true);
  assert.equal(isTradingDay('2026-12-12'), false, 'Saturday');
  ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-03'].forEach((d) => {
    assert.equal(isTradingDay(d), d === '2027-05-03', d);
  });
  assert.equal(isTradingDay('2026-05-01'), false, 'Labour Day');
  const at = (iso) => lastCompletedTradingDay(new Date(iso));
  assert.equal(at('2026-12-09T20:59:00Z'), '2026-12-08', '21:59 in Frankfurt: the day is not over');
  assert.equal(at('2026-12-09T21:00:00Z'), '2026-12-09');
  assert.equal(at('2026-12-12T10:00:00Z'), '2026-12-11', 'Saturday: Friday');
  assert.equal(at('2026-12-28T08:00:00Z'), '2026-12-23', 'after Christmas');
  assert.equal(at('2027-03-30T08:00:00Z'), '2027-03-25', 'after Easter');
  assert.equal(at('2026-07-01T20:30:00Z'), '2026-07-01', 'summer time: 22:30 in Frankfurt');
});

test('the pages\' paths: under www\'s daily trading statistics (en) and its German twin; on dbg-eurex; publishable', () => {
  assert.deepEqual(TRADING_PATHS, {
    en: '/ex-en/data/statistics/trading-statistics/daily-trading-volumes',
    de: '/ex-de/marktdaten/statistik/handelsstatistik/taegliche-handelsvolumen',
  });
  assert.equal(tradingPagePath('2026-12-09', 'en'), '/ex-en/data/statistics/trading-statistics/daily-trading-volumes/2026-12-09');
  assert.equal(tradingPagePath('2026-12-09', 'de'), '/ex-de/marktdaten/statistik/handelsstatistik/taegliche-handelsvolumen/2026-12-09');
  assert.equal(tradingVolumeKind(TRADING_PATHS.en), 'overview');
  assert.equal(tradingVolumeKind(tradingPagePath('2026-12-09', 'de')), 'day');
  assert.equal(tradingVolumeKind('/ex-de/marktdaten/statistik/handelsstatistik'), null, 'the site\'s own list page is not ours');
  assert.equal(tradingVolumeKind(`${TRADING_PATHS.en}/2026-13-09`), null);
  assert.equal(tradingVolumeKind(`${TRADING_PATHS.en}/2026-12-09/x`), null);
  assert.ok(publishable(tradingPagePath('2026-12-09', 'en')));
  assert.equal(siteOf(TRADING_PATHS.de), 'dbg-eurex');
});

const summary = () => tradingSummary(parseTradingReport(reportText(), { date: '2026-12-09', name: 'sr20261209.txt' }));

test('tradingDayPage: the business date prominent (title, first line), the header totals, the groups with their call/put ratio, the top products; the twin linked; Eurex theme', () => {
  const en = tradingDayPage(summary(), 'en', { file: 'sr20261209.txt', at: '2026-12-09T22:30:00Z' });
  assert.equal(en.path, tradingPagePath('2026-12-09', 'en'));
  assert.match(en.title, /9 December 2026/);
  assert.match(en.html, /<h1>Daily trading volumes: 9 December 2026<\/h1>/);
  assert.match(en.html, /Business date: Wednesday, 9 December 2026/);
  assert.match(en.html, /7,710/, 'total contracts');
  assert.match(en.html, /OINX/);
  assert.match(en.html, /1\.25/, 'the call/put ratio');
  assert.match(en.html, /FESX/);
  assert.match(en.html, /OESX/);
  assert.match(en.html, /sr20261209\.txt/, 'the source file');
  assert.match(en.html, new RegExp(tradingPagePath('2026-12-09', 'de')), 'the German twin');
  assert.match(en.html, /<div>Theme<\/div><div>eurex<\/div>/);
  assert.ok(!/today|heute/i.test(en.html), 'never "today"');
  const de = tradingDayPage(summary(), 'de', { file: 'sr20261209.txt', at: '2026-12-09T22:30:00Z' });
  assert.match(de.html, /<h1>Tägliche Handelsvolumen: 9\. Dezember 2026<\/h1>/);
  assert.match(de.html, /Handelstag: Mittwoch, 9\. Dezember 2026/);
  assert.match(de.html, /7\.710/);
  assert.match(de.html, /1,25/);
  const test = tradingDayPage({ ...summary(), testdata: true }, 'en', { file: 'sr20261209.txt', at: '2026-12-09T22:30:00Z' });
  assert.match(test.html, /Testdaten/);
});

test('tradingOverviewPage: the newest report shown with its business date, never an older one; every business date listed, newest first', () => {
  const newest = summary();
  const page = tradingOverviewPage(newest, ['2026-12-07', '2026-12-09', '2026-12-08'], 'en');
  assert.equal(page.path, TRADING_PATHS.en);
  assert.match(page.html, /Newest report: business date Wednesday, 9 December 2026/);
  const links = [...page.html.matchAll(/href="([^"]+daily-trading-volumes\/[^"]+)"/g)].map((m) => m[1].split('/').pop());
  assert.deepEqual(links.slice(0, 3), ['2026-12-09', '2026-12-08', '2026-12-07']);
  assert.throws(() => tradingOverviewPage({ ...newest, date: '2026-12-08' }, ['2026-12-09', '2026-12-08'], 'en'), /newest/);
  assert.match(tradingOverviewPage(newest, ['2026-12-09'], 'de').html, /Neuester Bericht: Handelstag Mittwoch, 9\. Dezember 2026/);
});

const www = [
  { expiry: '2026-12', last: 25371, volume: 27492, openInterest: 39456 },
  { expiry: '2027-03', last: 25607, volume: 638, openInterest: 2696 },
  { expiry: '2027-06', last: 26137, volume: 0, openInterest: 0 },
];
const report = {
  date: '2026-12-09', file: 'sr20261209.txt', testdata: false, rows: [['2026-12', 1000, 4000, 250], ['2027-03', 200, 1000, 50]],
};

test('reportFigures: the report\'s volume, open interest and trades for every contract month when it is not older than the last completed trading day; www\'s quotes stay; never mixed', () => {
  const r = reportFigures(www, report, '2026-12-09');
  assert.deepEqual(r.figures, {
    source: 'report', date: '2026-12-09', file: 'sr20261209.txt', testdata: false,
  });
  assert.deepEqual(r.expiries.map((e) => [e.expiry, e.last, e.volume, e.openInterest, e.trades]), [
    ['2026-12', 25371, 1000, 4000, 250],
    ['2027-03', 25607, 200, 1000, 50],
    ['2027-06', 26137, 0, 0, 0],
  ], 'a month the report has no figures for is 0 of that day, not www\'s');
  const old = reportFigures(www, report, '2026-12-10');
  assert.deepEqual(old.figures, { source: 'www' });
  assert.deepEqual(old.expiries, www, 'older than the last completed trading day: www\'s figures');
  assert.deepEqual(reportFigures(www, null, '2026-12-09'), { expiries: www, figures: { source: 'www' } });
});
