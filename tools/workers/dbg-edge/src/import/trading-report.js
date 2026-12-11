/**
 * Eurex's host print report "Trading Quantities" (order 209), read with the generic print-report
 * parser (print-report.js) and this configuration: the title with the business date and time, the
 * header totals, four sections (options and futures per product, product groups, the Futures
 * Market Overview per product and contract month) and Index Information, read past and never kept
 * (its values do not fit their labels; nothing of it is stored or shown).
 *
 * The checks (each refuses the whole file, naming its section and check; nothing is written):
 * - *SMO* is the sum of the options rows in all seven columns; *SMF* the sum of the futures rows;
 *   *SUM* is *SMO* + *SMF* (series; volume = calls + puts + futures; open interest and trades
 *   likewise);
 * - header: Calls and Puts are *SMO*'s call and put volume, Options (tot.) = Calls + Puts,
 *   Futures (tot.) is *SMF*'s volume, the total contracts = Options + Futures, the series *SUM*'s;
 * - product groups: F*** is the sum of the F groups (volume and open interest), O*** volume the
 *   sum of the O groups', F*** volume sum is *SMF*'s volume, O*** call and put volume *SMO*'s
 *   (O*** open interest is not checked against the O groups: it is *SMO*'s, not their sum);
 * - Futures Market Overview: per product, volume, open interest and trades add up to the
 *   product's row of the futures section, and every product there is in that section.
 * A blank cell counts as 0. The title's date must be the business date of the file name.
 * Tests: test/print-report.test.mjs.
 */
import { parsePrintReport } from './print-report.js';

const MONTHS = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};
const OPTIONS = 'Trading and Position Summary per Product (Options)';
const FUTURES = 'Trading and Position Summary per Product (Futures)';
const GROUPS = 'Trading and Position Summary per Product Group';
const OVERVIEW = 'Futures Market Overview';

const label = (key) => ({ key, type: 'label' });
const int = (key, l) => ({ key, type: 'int', label: l });

/** the report's configuration for parsePrintReport */
export const TRADING_QUANTITIES = {
  // order 209b: aligned print lines pad with runs of spaces between words, numbers and
  // punctuation; the patterns allow them there and stay anchored to the whole (trimmed) line
  title: /^Trading\s+Quantities\s+at\s+(\d{2})-([A-Z][a-z]{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})\.(\d{2})$/,
  header: [
    { key: 'options', label: 'Calls: …, Puts: …, Options (tot.) : …', re: /^Calls\s*:\s*(\d+)\s*,\s*Puts\s*:\s*(\d+)\s*,\s*Options\s*\(\s*tot\.\s*\)\s*:\s*(\d+)$/ },
    { key: 'futures', label: 'Futures (tot.) : …', re: /^Futures\s*\(\s*tot\.\s*\)\s*:\s*(\d+)$/ },
    { key: 'total', label: 'Total of … contracts in … series.', re: /^Total\s+of\s+(\d+)\s+contracts\s+in\s+(\d+)\s+series\s*\.$/ },
  ],
  marker: /Testdaten/,
  sections: [
    {
      key: 'options',
      title: OPTIONS,
      columns: [label('product'), int('series', 'Number of Series'), int('volumeCall', 'Trade Volume Call'), int('volumePut', 'Trade Volume Put'),
        int('oiCall', 'Open Interest Call'), int('oiPut', 'Open Interest Put'), int('tradesCall', 'Number of Trades Call'), int('tradesPut', 'Number of Trades Put')],
    },
    {
      key: 'futures',
      title: FUTURES,
      columns: [label('product'), int('series', 'Number of Series'), int('volume', 'Trade Volume'), int('oi', 'Open Interest'), int('trades', 'Number of Trades')],
    },
    {
      key: 'groups',
      title: GROUPS,
      columns: [label('group'), int('volumeCall', 'Traded Volume Call'), int('volumePut', 'Traded Volume Put'), int('volumeSum', 'Traded Volume Sum'),
        { key: 'ratio', type: 'ratio', label: 'Call/Put-Ratio' }, int('oiCall', 'Open Interest Call'), int('oiPut', 'Open Interest Put'), int('oiSum', 'Open Interest Sum')],
    },
    {
      key: 'overview',
      title: OVERVIEW,
      columns: [label('product'), { key: 'contract', type: 'date', label: 'CntrDate' }, int('volume', 'Volume'),
        { key: 'open', type: 'price' }, { key: 'last', type: 'price' }, { key: 'high', type: 'price' }, { key: 'low', type: 'price' },
        int('oi', 'OpnInt'), int('trades', 'Trades')],
    },
    { key: 'index', title: 'Index Information', skip: true },
  ],
};

const n = (v) => v || 0;
const sumOf = (rows, key) => rows.reduce((s, r) => s + n(r[key]), 0);
const strip = ({ line, ...rest }) => rest;
const CODE = /^[A-Z0-9]{3,5}$/i;

/**
 * every failed check of a read report, as "section "<title>": <check>: …" or "header: …"; [] when
 * every check holds
 */
export function tradingChecks(r) {
  const failed = [];
  const expect = (where, what, got, want) => {
    if (got !== want) failed.push(`${where}: ${what}: ${got}, expected ${want}`);
  };
  const s1 = `section "${OPTIONS}"`;
  const s2 = `section "${FUTURES}"`;
  const s3 = `section "${GROUPS}"`;
  const s4 = `section "${OVERVIEW}"`;
  const optCols = [['series', 'series'], ['volumeCall', 'trade volume call'], ['volumePut', 'trade volume put'], ['oiCall', 'open interest call'],
    ['oiPut', 'open interest put'], ['tradesCall', 'trades call'], ['tradesPut', 'trades put']];
  optCols.forEach(([k, l]) => expect(s1, `*SMO* = the sum of the options rows, ${l}`, n(r.smo[k]), sumOf(r.options, k)));
  [['series', 'series'], ['volume', 'trade volume'], ['oi', 'open interest'], ['trades', 'trades']]
    .forEach(([k, l]) => expect(s2, `*SMF* = the sum of the futures rows, ${l}`, n(r.smf[k]), sumOf(r.futures, k)));
  expect(s2, '*SUM* = *SMO* + *SMF*, series', n(r.sum.series), n(r.smo.series) + n(r.smf.series));
  expect(s2, '*SUM* = *SMO* + *SMF*, volume (calls + puts + futures)', n(r.sum.volume), n(r.smo.volumeCall) + n(r.smo.volumePut) + n(r.smf.volume));
  expect(s2, '*SUM* = *SMO* + *SMF*, open interest', n(r.sum.oi), n(r.smo.oiCall) + n(r.smo.oiPut) + n(r.smf.oi));
  expect(s2, '*SUM* = *SMO* + *SMF*, trades', n(r.sum.trades), n(r.smo.tradesCall) + n(r.smo.tradesPut) + n(r.smf.trades));
  const h = r.header;
  expect('header', 'Calls = *SMO* trade volume call', h.calls, n(r.smo.volumeCall));
  expect('header', 'Puts = *SMO* trade volume put', h.puts, n(r.smo.volumePut));
  expect('header', 'Options (tot.) = Calls + Puts', h.options, h.calls + h.puts);
  expect('header', 'Futures (tot.) = *SMF* trade volume', h.futures, n(r.smf.volume));
  expect('header', 'total contracts = Options (tot.) + Futures (tot.)', h.contracts, h.options + h.futures);
  expect('header', 'series = *SUM* series', h.series, n(r.sum.series));
  const fGroups = r.groups.filter((g) => /^F/i.test(g.group));
  const oGroups = r.groups.filter((g) => /^O/i.test(g.group));
  [['volumeCall', 'volume call'], ['volumePut', 'volume put'], ['volumeSum', 'volume sum'], ['oiCall', 'open interest call'],
    ['oiPut', 'open interest put'], ['oiSum', 'open interest sum']]
    .forEach(([k, l]) => expect(s3, `F*** = the sum of the F groups, ${l}`, n(r.fTotal[k]), sumOf(fGroups, k)));
  [['volumeCall', 'volume call'], ['volumePut', 'volume put'], ['volumeSum', 'volume sum']]
    .forEach(([k, l]) => expect(s3, `O*** = the sum of the O groups, ${l}`, n(r.oTotal[k]), sumOf(oGroups, k)));
  expect(s3, 'F*** volume sum = *SMF* trade volume', n(r.fTotal.volumeSum), n(r.smf.volume));
  expect(s3, 'O*** volume call = *SMO* trade volume call', n(r.oTotal.volumeCall), n(r.smo.volumeCall));
  expect(s3, 'O*** volume put = *SMO* trade volume put', n(r.oTotal.volumePut), n(r.smo.volumePut));
  const byProduct = new Map(r.futures.map((f) => [f.product, f]));
  const per = new Map();
  r.overview.forEach((o) => {
    const t = per.get(o.product) || { volume: 0, oi: 0, trades: 0 };
    t.volume += n(o.volume);
    t.oi += n(o.oi);
    t.trades += n(o.trades);
    per.set(o.product, t);
  });
  per.forEach((t, product) => {
    const f = byProduct.get(product);
    if (!f) {
      failed.push(`${s4}: ${product} is not in section "${FUTURES}"`);
      return;
    }
    expect(s4, `${product} volume = its row in section 2`, t.volume, n(f.volume));
    expect(s4, `${product} open interest = its row in section 2`, t.oi, n(f.oi));
    expect(s4, `${product} trades = its row in section 2`, t.trades, n(f.trades));
  });
  return failed;
}

const totalRow = (rows, code, title) => {
  const hit = rows.filter((x) => x.product === code || x.group === code);
  if (hit.length !== 1) throw new Error(`section "${title}": ${hit.length ? 'more than one' : 'no'} row ${code}`);
  return strip(hit[0]);
};

/**
 * the report of a file: { date, time, testdata, header, options, smo, futures, smf, sum, groups,
 * fTotal, oTotal, overview }; throws Error (a refusal) on the first failed check. `date` is the
 * business date of the file name ('YYYY-MM-DD').
 */
export function parseTradingReport(text, { date } = {}) {
  const p = parsePrintReport(text, TRADING_QUANTITIES);
  const [, dd, mon, yyyy, hh, mi, ss] = p.title;
  const month = MONTHS[mon];
  if (!month) throw new Error(`line 1: "${mon}" is no month`);
  const titleDate = `${yyyy}-${String(month).padStart(2, '0')}-${dd}`;
  if (date && titleDate !== date) {
    throw new Error(`line 1: the title's date ${dd}-${mon}-${yyyy} is not the business date of the file name (${date})`);
  }
  const [o, f, g] = ['options', 'futures', 'groups'].map((k) => p.sections[k].rows);
  const products = (rows, title) => rows.filter((x) => !/^\*/.test(x.product)).map((x) => {
    if (!CODE.test(x.product)) throw new Error(`section "${title}", line ${x.line}: "${x.product}" is no product code`);
    return strip(x);
  });
  const groups = g.filter((x) => !/\*/.test(x.group)).map((x) => {
    if (!CODE.test(x.group)) throw new Error(`section "${GROUPS}", line ${x.line}: "${x.group}" is no product group`);
    return strip(x);
  });
  const overview = p.sections.overview.rows.map((x) => {
    if (!CODE.test(x.product)) throw new Error(`section "${OVERVIEW}", line ${x.line}: "${x.product}" is no product code`);
    if (!x.contract) throw new Error(`section "${OVERVIEW}", line ${x.line}: no contract date`);
    return strip(x);
  });
  const h = p.header;
  const r = {
    date: titleDate,
    time: `${hh}:${mi}:${ss}`,
    testdata: p.marked,
    header: {
      calls: Number(h.options[1]),
      puts: Number(h.options[2]),
      options: Number(h.options[3]),
      futures: Number(h.futures[1]),
      contracts: Number(h.total[1]),
      series: Number(h.total[2]),
    },
    options: products(o, OPTIONS),
    smo: totalRow(o, '*SMO*', OPTIONS),
    futures: products(f, FUTURES),
    smf: totalRow(f, '*SMF*', FUTURES),
    sum: totalRow(f, '*SUM*', FUTURES),
    groups,
    fTotal: totalRow(g, 'F***', GROUPS),
    oTotal: totalRow(g, 'O***', GROUPS),
    overview,
  };
  const failed = tradingChecks(r);
  if (failed.length) {
    throw new Error(`${failed[0]}${failed.length > 1 ? ` (and ${failed.length - 1} more failed check${failed.length > 2 ? 's' : ''})` : ''}`);
  }
  return r;
}

/**
 * what the pages need (stored in D1 trading_reports): the header totals, every product group with
 * its call/put ratio, the top futures and options products by volume, the counts
 */
export function tradingSummary(r, { top = 10 } = {}) {
  const byVolume = (a, b) => b.volume - a.volume || a.product.localeCompare(b.product);
  return {
    date: r.date,
    time: r.time,
    testdata: r.testdata,
    header: r.header,
    groups: r.groups.map((x) => ({ ...x })),
    totals: { futures: { ...r.fTotal }, options: { ...r.oTotal } },
    topFutures: r.futures.map((x) => ({
      product: x.product, volume: n(x.volume), oi: n(x.oi), trades: n(x.trades),
    })).sort(byVolume).slice(0, top),
    topOptions: r.options.map((x) => ({
      product: x.product,
      volume: n(x.volumeCall) + n(x.volumePut),
      volumeCall: n(x.volumeCall),
      volumePut: n(x.volumePut),
      oi: n(x.oiCall) + n(x.oiPut),
    })).sort(byVolume).slice(0, top),
    counts: { options: r.options.length, futures: r.futures.length, overview: r.overview.length },
  };
}

/**
 * the Futures Market Overview per product (stored in D1 trading_report_futures): product ->
 * [[contract month 'YYYY-MM', volume, open interest, trades]] for the months with a figure; a
 * product without any is left out. Two contracts in one month are added up.
 */
export function futuresByProduct(r) {
  const out = new Map();
  r.overview.forEach((o) => {
    if (!n(o.volume) && !n(o.oi) && !n(o.trades)) return;
    const rows = out.get(o.product) || [];
    const month = o.contract.slice(0, 7);
    const same = rows.find((x) => x[0] === month);
    if (same) {
      same[1] += n(o.volume);
      same[2] += n(o.oi);
      same[3] += n(o.trades);
    } else rows.push([month, n(o.volume), n(o.oi), n(o.trades)]);
    out.set(o.product, rows);
  });
  return out;
}
