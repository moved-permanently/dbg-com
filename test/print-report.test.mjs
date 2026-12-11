/* order 209: the connector for sectioned host print reports (print-report.js, generic) and its
   configuration for Eurex's "Trading Quantities" (trading-report.js): sections found by their
   title lines, columns placed by position (blank cells), all three line endings, trailing
   spaces, the checks (each refuses the file naming its section and check), section 5 (Index
   Information) read past and never stored. The report is invented (Testdaten:
   test/fixtures/print-report-testdaten.mjs). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportLines, parsePrintReport } from '../tools/workers/dbg-edge/src/import/print-report.js';
import {
  parseTradingReport, tradingChecks, tradingSummary, futuresByProduct, TRADING_QUANTITIES,
} from '../tools/workers/dbg-edge/src/import/trading-report.js';
import { reportParts, reportText } from './fixtures/print-report-testdaten.mjs';

const DATE = '2026-12-09';
const parse = (text, extra = {}) => parseTradingReport(text, { date: DATE, name: 'sr20261209.txt', ...extra });

test('reportLines: CR, CRLF and LF in one file, trailing spaces trimmed, line numbers kept; a tab is refused', () => {
  const lines = reportLines('a\rb  \r\n\r\nc\nd \n');
  assert.deepEqual(lines.map((l) => l.text), ['a', 'b', '', 'c', 'd', '']);
  assert.deepEqual(lines.map((l) => l.n), [1, 2, 3, 4, 5, 6]);
  assert.throws(() => reportLines('a\tb\n'), /line 1: a tab/);
});

test('parsePrintReport: generic, by configuration: other titles and columns read the same way; a missing section is refused', () => {
  const config = {
    title: /^Testdaten Report (\d{4})$/,
    header: [{ key: 'count', re: /^Count: (\d+)$/ }],
    sections: [
      { key: 'a', title: 'First Part', columns: [{ key: 'code', type: 'label' }, { key: 'n', type: 'int' }, { key: 'p', type: 'price' }] },
      { key: 'skip', title: 'Skipped Part', skip: true },
    ],
  };
  const text = 'Testdaten Report 2026\rCount: 2\r\n\n   First Part\n\nCode   N        P\n----  --  -------\nAB     1   1.0000\nCD         2.5000\n\n  Skipped Part\nx y z\n';
  const r = parsePrintReport(text, config);
  assert.equal(r.title[1], '2026');
  assert.equal(r.header.count[1], '2');
  assert.deepEqual(r.sections.a.rows.map((x) => [x.code, x.n, x.p]), [['AB', 1, 1], ['CD', null, 2.5]]);
  assert.equal(r.sections.skip, undefined, 'a skipped section is not kept');
  assert.throws(() => parsePrintReport('Testdaten Report 2026\nCount: 2\n', config), /section "First Part" is missing/);
  assert.throws(() => parsePrintReport('Other 2026\n', config), /line 1/);
});

test('parseTradingReport: the Testdaten report: header, the four sections, the Index Information section left out', () => {
  const r = parse(reportText());
  assert.equal(r.date, DATE);
  assert.equal(r.time, '22:15:03');
  assert.deepEqual(r.header, {
    calls: 1500, puts: 1210, options: 2710, futures: 5000, contracts: 7710, series: 761,
  });
  assert.deepEqual(r.options.map((o) => o.product), ['ODAX', 'OESX', '1TST'], 'a code may start with a digit');
  assert.deepEqual(r.smo, {
    product: '*SMO*', series: 750, volumeCall: 1500, volumePut: 1210, oiCall: 50100, oiPut: 43200, tradesCall: 270, tradesPut: 242,
  });
  assert.deepEqual(r.futures.map((f) => [f.product, f.volume, f.oi, f.trades]), [['FDAX', 1200, 5000, 300], ['FESX', 2500, 9000, 410], ['FGBL', 1300, 7000, 220]]);
  assert.deepEqual([r.smf.volume, r.sum.series, r.sum.volume, r.sum.oi, r.sum.trades], [5000, 761, 7710, 114300, 1442]);
  assert.deepEqual(r.groups.map((g) => [g.group, g.volumeSum, g.ratio]), [['FINX', 3700, null], ['FINT', 1300, null], ['OINX', 2700, 1.25], ['OSTK', 10, 0]]);
  assert.equal(r.fTotal.volumeSum, 5000);
  assert.equal(r.oTotal.oiCall, 50100);
  assert.equal(r.overview.length, 11);
  assert.deepEqual(r.overview[2], {
    product: 'FDAX', contract: '2027-06-18', volume: null, open: null, last: 26137, high: null, low: null, oi: null, trades: null,
  }, 'blank cells by their position');
  assert.equal(r.overview[8].last, 128.25);
  assert.equal('index' in r, false, 'Index Information: read past, nothing kept');
  assert.ok(!JSON.stringify(r).includes('TESTIDX'));
  assert.equal(r.testdata, false);
  assert.equal(parse(reportText(reportParts(), { testdata: true })).testdata, true, 'a Testdaten line marks the report');
});

test('parseTradingReport: LF only, CRLF only and CR only read the same', () => {
  const text = reportText();
  const base = parse(text);
  const lines = text.split(/\r\n|\r|\n/);
  ['\n', '\r\n', '\r'].forEach((end) => assert.deepEqual(parse(lines.join(end)), base, JSON.stringify(end)));
});

test('the title date must be the business date of the file name', () => {
  assert.throws(() => parse(reportText(), { date: '2026-12-10' }), /09-Dec-2026.*2026-12-10|business date/);
  const p = reportParts();
  p.title = 'Trading Quantities 09-Dec-2026';
  assert.throws(() => parse(reportText(p)), /line 1/);
});

/** the refusal for one change of the Testdaten report */
const refusal = (change) => {
  const p = reportParts();
  change(p);
  try {
    parse(reportText(p));
  } catch (e) {
    return e.message;
  }
  return null;
};

test('each check refuses the file, naming its section and its check', () => {
  // *SMO* = the options rows (each of the seven columns)
  [1, 2, 3, 4, 5, 6, 7].forEach((i) => {
    const m = refusal((p) => { p.options[0][i] += 1; p.smo[i] += 0; });
    assert.match(m, /Trading and Position Summary per Product \(Options\).*\*SMO\*/, `column ${i}`);
  });
  assert.match(refusal((p) => { p.futures[1][2] += 1; }), /\(Futures\).*\*SMF\*/);
  assert.match(refusal((p) => { p.all[2] += 1; }), /\(Futures\).*\*SUM\*/);
  assert.match(refusal((p) => { p.all[1] += 1; }), /\*SUM\*.*series/);
  // the header
  assert.match(refusal((p) => { p.header.calls += 1; }), /header.*Calls/);
  assert.match(refusal((p) => { p.header.options += 1; }), /header.*Options \(tot\.\)/);
  assert.match(refusal((p) => { p.header.futures += 1; }), /header.*Futures \(tot\.\)/);
  assert.match(refusal((p) => { p.header.contracts += 1; }), /header.*contracts/);
  assert.match(refusal((p) => { p.header.series += 1; }), /header.*series/);
  // the product groups
  assert.match(refusal((p) => { p.groups[0][3] += 1; }), /Product Group.*F\*\*\*/);
  assert.match(refusal((p) => { p.groups[0][7] += 1; }), /Product Group.*F\*\*\*.*open interest/);
  assert.match(refusal((p) => { p.groups[2][1] += 1; p.groups[2][3] += 1; }), /Product Group.*O\*\*\*/);
  assert.match(refusal((p) => { p.fTotal[3] += 1; p.groups[0][3] += 1; }), /F\*\*\*.*\*SMF\*/);
  assert.match(refusal((p) => { p.oTotal[1] += 1; p.groups[2][1] += 1; p.groups[2][3] += 1; p.oTotal[3] += 1; }), /O\*\*\*.*\*SMO\*/);
  // the Futures Market Overview against section 2
  assert.match(refusal((p) => { p.overview[0][2] += 1; }), /Futures Market Overview.*FDAX.*volume/);
  assert.match(refusal((p) => { p.overview[0][7] += 1; }), /Futures Market Overview.*FDAX.*open interest/);
  assert.match(refusal((p) => { p.overview[4][8] += 1; }), /Futures Market Overview.*FESX.*trades/);
  assert.match(refusal((p) => { p.overview.push(['FXXX', '20261218', null, null, null, null, null, null, null]); }), /Futures Market Overview.*FXXX.*not in/);
  // not a check: O*** open interest is SMO's, not the sum of the O groups (the fixture has it so)
  assert.equal(refusal(() => {}), null);
});

test('a cell that is not what its column holds is refused with its line; tradingChecks lists every failed check', () => {
  assert.match(refusal((p) => { p.futures[0][2] = '12x0'; }), /line \d+.*Trade Volume|line \d+/);
  assert.match(refusal((p) => { p.overview[0][4] = '25371.00'; }), /line \d+/, 'prices have four decimals');
  const r = parse(reportText());
  r.smo.volumeCall += 1;
  r.header.series += 1;
  const failed = tradingChecks(r);
  assert.ok(failed.length >= 2);
  assert.ok(failed.every((f) => /^section "|^header/.test(f)));
});

test('tradingSummary: what the pages need (header, groups with their ratio, the top products by volume); futuresByProduct: per product the contract months with figures only', () => {
  const r = parse(reportText());
  const s = tradingSummary(r, { top: 2 });
  assert.equal(s.date, DATE);
  assert.deepEqual(s.header, r.header);
  assert.deepEqual(s.topFutures.map((f) => f.product), ['FESX', 'FGBL']);
  assert.deepEqual(s.topOptions.map((o) => [o.product, o.volume]), [['OESX', 1600], ['ODAX', 1100]]);
  assert.equal(s.groups.length, 4);
  assert.deepEqual(s.counts, { options: 3, futures: 3, overview: 11 });
  const f = futuresByProduct(r);
  assert.deepEqual(f.get('FDAX'), [['2026-12', 1000, 4000, 250], ['2027-03', 200, 1000, 50]]);
  assert.deepEqual([...f.keys()], ['FDAX', 'FESX', 'FGBL']);
  assert.ok(TRADING_QUANTITIES.sections.some((x) => x.title === 'Index Information' && x.skip));
});

/** order 209b: the header lines as an aligned print line pads them: runs of spaces anywhere */
const PADDED = {
  'Trading Quantities at 09-Dec-2026 22:15:03.27': '  Trading   Quantities  at   09-Dec-2026    22:15:03.27',
  'Calls: 1500, Puts: 1210, Options (tot.) : 2710': 'Calls :   1500 ,   Puts:    1210,     Options  ( tot. )   :     2710',
  'Futures (tot.) : 5000': 'Futures   (tot.)    :      5000',
  'Total of 7710 contracts in 761 series.': 'Total   of    7710   contracts    in      761  series .',
};
const pad = (text) => Object.entries(PADDED).reduce((t, [plain, padded]) => t.split(plain).join(padded), text);

test('order 209b: header and title lines with runs of spaces between words, numbers and punctuation are read as the plain ones; still anchored', () => {
  const plain = reportText();
  const padded = pad(plain);
  Object.values(PADDED).forEach((p) => assert.ok(padded.includes(p), p));
  assert.deepEqual(parse(padded), parse(plain));
  // anchored: something after the line's end, or before its start, is no header line
  assert.throws(() => parse(plain.split('Total of 7710 contracts in 761 series.').join('Total of 7710 contracts in 761 series. 12')), /header: no line "Total of/);
  assert.throws(() => parse(plain.split('Futures (tot.) : 5000').join('Futures (tot.) : 5000 x')), /header: no line "Futures/);
  assert.throws(() => parse(plain.split('Trading Quantities at').join('Old Trading Quantities at')), /line 1/);
});
