/**
 * The showcase's "Trading Quantities" report for the file drop (order 209): sr<YYYYMMDD>.txt for
 * the last completed trading day, in the layout the connector reads (trading-report.js), built
 * from the Eurex futures figures the Worker already read from www.eurex.com for
 * /api/market/eurex/futures/{product} (kept in D1 futures_seen, api/trading-figures.js): volume
 * and open interest per contract month as www showed them, last as www's last (else its
 * settlement). Everything else is invented and marked as Testdaten (a line "Testdaten" in the
 * header, which the pages show): the trades, open/high/low, the options products (OTST1, OTST2)
 * and their figures, the product groups, the Index Information row. Every check of the connector
 * holds. No www read of its own: without figures read yet it answers 503.
 * GET /api/import/sample/eurex-trading-report. Tests: test/trading-plan.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { lastCompletedTradingDay } from '../api/trading-days.js';
import { futuresSeen } from '../api/trading-figures.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// interest-rate futures (the rest counts as index futures), for the invented groups
const RATES = /^(FGB|FBT|FOAT|FBEU|FBON|FSTR|FEU3)/;

/** the third Friday of a month 'YYYY-MM' as YYYYMMDD (an invented contract day) */
function contractDay(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const day = 1 + ((5 - first + 7) % 7) + 14;
  return `${y}${String(m).padStart(2, '0')}${String(day).padStart(2, '0')}`;
}

const price = (v) => (v === null || v === undefined ? '' : Number(v).toFixed(4));
const pad = (v, w) => String(v ?? '').padStart(w);
const widths = (rows, heads) => heads.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length)));
const line = (r, w) => r.map((c, i) => (i === 0 ? String(c ?? '').padEnd(w[0]) : pad(c ?? '', w[i]))).join('  ');
const dashes = (w) => w.map((x) => '-'.repeat(x)).join('  ');

/** { name, text } for the business date ('YYYY-MM-DD') from www's figures per product */
export function showcaseTradingReport({ date, products, time = '22:15:03.00' }) {
  const futures = [];
  const overview = [];
  (products || []).forEach((p) => {
    let volume = 0;
    let oi = 0;
    let trades = 0;
    (p.expiries || []).forEach((e) => {
      const v = e.volume || 0;
      const o = e.openInterest || 0;
      // Testdaten: about one trade per nine contracts
      const t = v ? Math.max(1, Math.ceil(v / 9)) : 0;
      const last = e.last ?? e.settlement ?? null;
      const spread = last === null ? 0 : Math.round(last * 0.002 * 10000) / 10000;
      overview.push([p.product, contractDay(e.expiry), v || '', v && last !== null ? price(last - spread / 2) : '',
        price(last), v && last !== null ? price(last + spread) : '', v && last !== null ? price(last - spread) : '', o || '', t || '']);
      volume += v;
      oi += o;
      trades += t;
    });
    futures.push([p.product, (p.expiries || []).length, volume, oi, trades]);
  });
  // Testdaten: two invented options products, sized from the futures volume
  const base = Math.max(10, Math.round(futures.reduce((s, f) => s + f[2], 0) / 20));
  const options = [
    ['OTST1', 120, base, Math.round(base * 0.8), base * 40, base * 35, Math.ceil(base / 12), Math.ceil(base / 14)],
    ['OTST2', 60, Math.round(base / 3), Math.round(base / 2), base * 9, base * 11, Math.ceil(base / 30), Math.ceil(base / 25)],
  ];
  const sum = (rows, i) => rows.reduce((s, r) => s + (Number(r[i]) || 0), 0);
  const smo = ['*SMO*', ...[1, 2, 3, 4, 5, 6, 7].map((i) => sum(options, i))];
  const smf = ['*SMF*', ...[1, 2, 3, 4].map((i) => sum(futures, i))];
  const all = ['*SUM*', smo[1] + smf[1], smo[2] + smo[3] + smf[2], smo[4] + smo[5] + smf[3], smo[6] + smo[7] + smf[4]];
  const fGroup = (code, rows) => [code, 0, 0, sum(rows, 2), '', 0, 0, sum(rows, 3)];
  const rates = futures.filter((f) => RATES.test(f[0]));
  const index = futures.filter((f) => !RATES.test(f[0]));
  const ratio = (c, p) => (p ? (c / p).toFixed(2) : '');
  const groups = [
    ...(index.length ? [fGroup('FINX', index)] : []),
    ...(rates.length ? [fGroup('FINT', rates)] : []),
    ['OINX', smo[2], smo[3], smo[2] + smo[3], ratio(smo[2], smo[3]), smo[4], smo[5], smo[4] + smo[5]],
  ];
  const fRows = groups.filter((g) => g[0].startsWith('F'));
  const fTotal = ['F***', 0, 0, sum(fRows, 3), '', 0, 0, sum(fRows, 7)];
  const oTotal = ['O***', smo[2], smo[3], smo[2] + smo[3], ratio(smo[2], smo[3]), smo[4], smo[5], smo[4] + smo[5]];
  const [y, m, d] = date.split('-');
  const out = [];
  const cr = (s) => out.push(`${s}\r`);
  const crlf = (s) => out.push(`${s}\r\n`);
  const lf = (s) => out.push(`${s}\n`);
  // order 209b: the header padded as the host's aligned lines are (runs of spaces)
  const n = (v, w = 10) => String(v).padStart(w);
  cr(`Trading Quantities at   ${d}-${MON[Number(m) - 1]}-${y}   ${time}`);
  cr('');
  cr(`Calls: ${n(smo[2])},   Puts: ${n(smo[3])},   Options (tot.)   : ${n(smo[2] + smo[3])}`);
  cr(`Futures (tot.)   : ${n(smf[2])}`);
  cr(`Total of ${n(smo[2] + smo[3] + smf[2])} contracts in ${n(all[1], 8)} series.`);
  lf('Testdaten: built for the showcase from public Eurex futures figures; trades, prices other than last, options and groups invented');
  crlf('');
  const section = (title, heads, rows, tail = []) => {
    const w = widths([...rows, ...tail.flatMap((t) => t.rows)], heads);
    lf(`                    ${title}`);
    lf('');
    lf(line(heads, w));
    lf(dashes(w));
    rows.forEach((r) => lf(line(r, w)));
    tail.forEach((t) => {
      lf(dashes(w));
      if (t.caption) {
        lf(`                         ${t.caption}`);
        lf(dashes(w));
      }
      t.rows.forEach((r) => lf(line(r, w)));
    });
    crlf('');
  };
  section(
    'Trading and Position Summary per Product (Options)',
    ['Product', 'Series', 'VolCall', 'VolPut', 'OICall', 'OIPut', 'TrCall', 'TrPut'],
    options,
    [{ caption: 'SUM OF OPTIONS PRODUCTS', rows: [smo] }],
  );
  section(
    'Trading and Position Summary per Product (Futures)',
    ['Product', 'Series', 'Volume(IPS)', 'OpenInt', 'Trades'],
    futures,
    [{ caption: 'SUM OF FUTURE PRODUCTS', rows: [smf] }, { caption: 'SUM OF  ALL   PRODUCTS', rows: [all] }],
  );
  section(
    'Trading and Position Summary per Product Group',
    ['Group', 'VolCall', 'VolPut', 'VolSum', 'C/P', 'OICall', 'OIPut', 'OISum'],
    groups,
    [{ rows: [fTotal, oTotal] }],
  );
  section('Futures Market Overview', ['Prod', 'CntrDate', 'Volume', 'Open', 'Last', 'High', 'Low', 'OpnInt', 'Trades'], overview);
  section('Index Information', ['Index', 'Time', 'Open', 'Last', 'High', 'Low'], [['TESTDATEN', '22:00:00', '1.0000', '1.0000', '1.0000', '1.0000']]);
  return { name: `sr${y}${m}${d}.txt`, text: out.join('') };
}

/** GET /api/import/sample/eurex-trading-report: the file as a download */
export async function tradingShowcase(env, now = new Date()) {
  const seen = await futuresSeen(env);
  if (!seen.length) {
    throw new ApiError(503, 'no-figures', 'no Eurex futures figures read yet: open a page with the futures-prices block once, then download the file again');
  }
  const date = lastCompletedTradingDay(now);
  const products = seen.map((s) => ({ product: s.product, expiries: s.expiries }));
  const file = showcaseTradingReport({ date, products });
  return new Response(file.text, {
    headers: {
      'content-type': 'text/plain; charset=us-ascii',
      'content-disposition': `attachment; filename="${file.name}"`,
      'x-file-name': file.name,
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}
