/* order 209: an invented host print report "Trading Quantities" (Testdaten) in the layout the
   connector reads: columns aligned with spaces, mixed line endings (CR for the header lines, CRLF
   for some blank lines, LF for the rest), trailing spaces, the five sections. Every number is
   invented and every check holds; the tests change one thing at a time. Built here, by hand, not
   by the showcase builder, so the two do not share a mistake. */

const pad = (v, w) => String(v ?? '').padStart(w);
const line = (cells, widths) => cells.map((c, i) => (i === 0 ? String(c).padEnd(widths[0]) : pad(c, widths[i]))).join('  ');
const dashes = (widths) => widths.map((w) => '-'.repeat(w)).join('  ');

export const OPTIONS = [
  // product, series, volume call, put, open interest call, put, trades call, put
  ['ODAX', 400, 600, 500, 20000, 18000, 120, 100],
  ['OESX', 300, 900, 700, 30000, 25000, 150, 140],
  ['1TST', 50, 0, 10, 100, 200, 0, 2],
];
export const FUTURES = [
  // product, series, volume, open interest, trades
  ['FDAX', 4, 1200, 5000, 300],
  ['FESX', 4, 2500, 9000, 410],
  ['FGBL', 3, 1300, 7000, 220],
];
// the overview rows: product, contract date, volume, open, last, high, low, open interest, trades
export const OVERVIEW = [
  ['FDAX', '20261218', 1000, '25300.0000', '25371.0000', '25400.0000', '25290.0000', 4000, 250],
  ['FDAX', '20270319', 200, '25600.0000', '25607.0000', '25650.0000', '25580.0000', 1000, 50],
  ['FDAX', '20270618', null, null, '26137.0000', null, null, null, null],
  ['FDAX', '20270917', null, null, null, null, null, null, null],
  ['FESX', '20261218', 2500, '5700.0000', '5712.0000', '5730.0000', '5690.0000', 9000, 410],
  ['FESX', '20270319', null, null, '5740.0000', null, null, null, null],
  ['FESX', '20270618', null, null, null, null, null, null, null],
  ['FESX', '20270917', null, null, null, null, null, null, null],
  ['FGBL', '20270308', 1300, '128.1000', '128.2500', '128.4000', '128.0000', 7000, 220],
  ['FGBL', '20270608', null, null, null, null, null, null, null],
  ['FGBL', '20270908', null, null, null, null, null, null, null],
];

const sum = (rows, i) => rows.reduce((n, r) => n + (r[i] || 0), 0);

/** the report's lines (without endings); `change` gets the parts to alter one thing */
export function reportParts() {
  const smo = ['*SMO*', ...[1, 2, 3, 4, 5, 6, 7].map((i) => sum(OPTIONS, i))];
  const smf = ['*SMF*', ...[1, 2, 3, 4].map((i) => sum(FUTURES, i))];
  const all = ['*SUM*', smo[1] + smf[1], smo[2] + smo[3] + smf[2], smo[4] + smo[5] + smf[3], smo[6] + smo[7] + smf[4]];
  const groups = [
    // group, volume call, put, sum, call/put ratio, open interest call, put, sum
    ['FINX', 0, 0, 3700, null, 0, 0, 14000],
    ['FINT', 0, 0, 1300, null, 0, 0, 7000],
    // the O groups' open interest does not add up to SMO's (as on the real report: no check)
    ['OINX', 1500, 1200, 2700, '1.25', 49000, 42000, 91000],
    ['OSTK', 0, 10, 10, '0.00', 100, 200, 300],
  ];
  const fTotal = ['F***', 0, 0, 5000, null, 0, 0, 21000];
  // as on the real report: O*** open interest is SMO's, not the sum of the O groups' rows
  const oTotal = ['O***', 1500, 1210, 2710, '1.24', smo[4], smo[5], smo[4] + smo[5]];
  return {
    title: 'Trading Quantities at 09-Dec-2026 22:15:03.27',
    header: {
      calls: smo[2], puts: smo[3], options: smo[2] + smo[3], futures: smf[2], contracts: smo[2] + smo[3] + smf[2], series: all[1],
    },
    options: OPTIONS.map((r) => [...r]),
    smo,
    futures: FUTURES.map((r) => [...r]),
    smf,
    all,
    groups,
    fTotal,
    oTotal,
    overview: OVERVIEW.map((r) => [...r]),
  };
}

const W1 = [7, 6, 8, 8, 9, 9, 7, 7];
const W2 = [7, 6, 9, 10, 8];
const W3 = [7, 8, 8, 8, 6, 9, 9, 9];
const W4 = [5, 8, 7, 11, 11, 11, 11, 8, 7];
const W5 = [9, 8, 10, 10, 10, 10];

/** the report text with its mixed line endings; parts from reportParts(), maybe changed */
export function reportText(parts = reportParts(), { testdata = false } = {}) {
  const p = parts;
  const out = [];
  const cr = (s) => out.push([s, '\r']);
  const crlf = (s) => out.push([s, '\r\n']);
  const lf = (s) => out.push([s, '\n']);
  cr(p.title);
  cr('');
  cr(`Calls: ${p.header.calls}, Puts: ${p.header.puts}, Options (tot.) : ${p.header.options}`);
  cr(`Futures (tot.) : ${p.header.futures}`);
  cr(`Total of ${p.header.contracts} contracts in ${p.header.series} series.`);
  if (testdata) lf('Testdaten: invented numbers');
  crlf('');
  lf('                    Trading and Position Summary per Product (Options)   ');
  lf('');
  lf('Product  Number      Trade Volume           Open Interest       Number of Trades');
  lf('Name     of Series   Call      Put        Call       Put        Call     Put');
  lf(dashes(W1));
  p.options.forEach((r) => lf(`${line(r, W1)}   `));
  lf(dashes(W1));
  lf('                         SUM OF OPTIONS PRODUCTS');
  lf(dashes(W1));
  lf(line(p.smo, W1));
  crlf('');
  lf('                    Trading and Position Summary per Product (Futures)');
  lf('');
  lf('Product  Number    Trade       Open      Number');
  lf('Name     of Series Volume(IPS) Interest  of Trades');
  lf(dashes(W2));
  p.futures.forEach((r) => lf(line(r, W2)));
  lf(dashes(W2));
  lf('                         SUM OF FUTURE PRODUCTS');
  lf(dashes(W2));
  lf(line(p.smf, W2));
  lf(dashes(W2));
  lf('                         SUM OF  ALL   PRODUCTS');
  lf(dashes(W2));
  lf(line(p.all, W2));
  lf('');
  lf('                    Trading and Position Summary per Product Group');
  lf('');
  lf('Product      Traded Volume              Call/Put     Open Interest');
  lf('Group     Call      Put      Sum        Ratio    Call       Put       Sum');
  lf(dashes(W3));
  p.groups.forEach((r) => lf(line(r, W3)));
  lf(dashes(W3));
  lf(line(p.fTotal, W3));
  lf(line(p.oTotal, W3));
  lf('');
  lf('                    Futures Market Overview');
  lf('');
  lf('Prod   CntrDate  Volume        Open        Last        High         Low   OpnInt  Trades');
  lf(dashes(W4));
  p.overview.forEach((r) => lf(`${line(r, W4)} `));
  lf('');
  lf('                    Index Information');
  lf('');
  lf('Index         Time       Open       Last       High        Low');
  lf(dashes(W5));
  // values that do not fit their labels: never read, never shown
  lf(line(['TESTIDX', '22:00:00', 'abc', '99999999', '-1.5', 'x'], W5));
  lf(line(['FDAX', '25371.0000', '1', '2', '3', '4'], W5));
  return out.map(([s, end]) => `${s}${end}`).join('');
}
