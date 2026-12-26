/**
 * Eurex futures quotes from www.eurex.com (public, 15 minutes delayed): the order book fragment
 * of a product page (bid, ask, last, change %, volume, open interest per expiry) and the daily
 * statistics API (settlement per expiry). Since order 209 volume, open interest and trades come
 * from the newest imported Eurex report where it fits (reportFigures).
 */
import { ApiError, upstream } from './http.js';
import { productList } from './eurex-products.js';
import { lastCompletedTradingDay } from './trading-days.js';
import { newestFuturesFigures, keepFuturesSeen } from './trading-figures.js';

const BASE = 'https://www.eurex.com';

export { PRODUCTS } from './eurex-products.js';

const MONTHS = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

/** "2026-11-30T18:03:51" in Frankfurt time -> ISO UTC. */
export function berlinToIso(local) {
  const asUtc = new Date(`${local}Z`);
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' })
    .formatToParts(asUtc).find((p) => p.type === 'timeZoneName').value; // "GMT+1"
  const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(name);
  const offset = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
  return new Date(asUtc.getTime() - offset * 60000).toISOString();
}

const text = (cell) => cell.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

function number(value) {
  const s = value.replace(/[,%+\s]/g, '');
  if (!s || /^n\.?a\.?$/i.test(value.trim())) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** The expiry rows and update time of a fullOrderBook fragment. */
export function parseOrderBook(html) {
  const updated = /@LastUpdated\(time='([^']+)'/.exec(html);
  const rows = [...html.matchAll(/<tr class="data[^"]*"[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, c]) => text(c));
    const [mon, year] = cells[1].split(/\s+/);
    return {
      expiry: `${year}-${MONTHS[mon] || '00'}`,
      bidSize: number(cells[2]),
      bid: number(cells[3]),
      ask: number(cells[4]),
      askSize: number(cells[5]),
      last: number(cells[6]),
      changePercent: number(cells[7]),
      volume: number(cells[8]),
      openInterest: number(cells[9]),
    };
  });
  return { time: updated ? berlinToIso(updated[1]) : null, rows };
}

/**
 * order 209: where volume, open interest and trades per contract month come from. The newest
 * imported "Trading Quantities" report (its rows [month, volume, open interest, trades]) when it is
 * not older than the last completed trading day: then all three come from it for every contract
 * month (a month without a figure there is 0 that day), with its business date; never some months
 * from the report and others from www. Otherwise www's figures as they are. The quotes (bid, ask,
 * last, change, settlement) are www's either way. { expiries, figures: { source: 'report', date,
 * file, testdata } | { source: 'www' } }
 */
export function reportFigures(expiries, report, lastCompleted) {
  if (!report || !lastCompleted || report.date < lastCompleted) return { expiries, figures: { source: 'www' } };
  const byMonth = new Map((report.rows || []).map((r) => [r[0], r]));
  return {
    expiries: expiries.map((e) => {
      const r = byMonth.get(e.expiry);
      return {
        ...e, volume: r ? r[1] : 0, openInterest: r ? r[2] : 0, trades: r ? r[3] : 0,
      };
    }),
    figures: {
      source: 'report', date: report.date, file: report.file, testdata: Boolean(report.testdata),
    },
  };
}

/**
 * GET /api/market/eurex/futures/{product}: the product's own two www requests (its order book
 * fragment, its statistics), never one for another product; since order 209 volume, open interest
 * and trades from the newest imported report where it fits (reportFigures, body.figures says which)
 */
export async function futures(code, env, ctx = null) {
  const products = await productList(env);
  const upper = String(code).toUpperCase();
  const product = Object.hasOwn(products, upper) ? products[upper] : null;
  if (!product) {
    const known = Object.keys(products).join(', ');
    throw new ApiError(404, 'unknown-product', `unknown product ${code}; known: ${known}`);
  }
  const [html, stats] = await Promise.all([
    // an order book without a row is a failed answer (26 Dec 2026: FBEU and FGBL had no expiries
    // here for a while when www showed them)
    upstream(`${BASE}${product.fragment}!fullOrderBook`, 60, {
      accept: 'text/html', valid: (answer) => parseOrderBook(answer).rows.length > 0,
    }),
    upstream(`${BASE}/api/v1/overallstatistics/${product.id}?filtertype=overview`, 600, { accept: 'application/json', as: 'json' }),
  ]);
  const book = parseOrderBook(html);
  const scale = 10 ** (product.decimals ?? 1);
  const round = (n) => (n == null ? null : Math.round(n * scale) / scale);
  const settle = {};
  (stats.dataRows || []).forEach((r) => {
    settle[`${String(r.date).slice(0, 4)}-${String(r.date).slice(4, 6)}`] = round(r.dSettle || null);
  });
  const fromWww = book.rows.map((r) => {
    const known = r.last != null && r.changePercent != null;
    const prev = known ? r.last / (1 + r.changePercent / 100) : null;
    return {
      ...r,
      change: prev == null ? null : round(r.last - prev),
      settlement: settle[r.expiry] ?? null,
    };
  });
  // order 209: www's figures kept for the showcase report (no www read of its own), once in 10 min
  const keeping = keepFuturesSeen(env, upper, fromWww);
  if (ctx?.waitUntil) ctx.waitUntil(keeping);
  const clock = env?.TRADING_CLOCK || Date.now;
  const report = await newestFuturesFigures(env, upper);
  const lastDay = lastCompletedTradingDay(new Date(clock()));
  const { expiries, figures } = reportFigures(fromWww, report, lastDay);
  return {
    body: {
      product: String(code).toUpperCase(),
      name: product.name,
      currency: product.currency,
      underlying: product.underlying,
      url: `${BASE}${product.page}`,
      expiries,
      figures,
    },
    meta: {
      source: 'Eurex (www.eurex.com)', asOf: book.time, delayMinutes: 15, mock: false,
    },
    maxAge: 30,
  };
}
