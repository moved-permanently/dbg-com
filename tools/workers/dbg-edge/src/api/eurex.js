/**
 * Eurex futures quotes from www.eurex.com (public, 15 minutes delayed): the order book fragment
 * of a product page (bid, ask, last, change %, volume, open interest per expiry) and the daily
 * statistics API (settlement per expiry).
 */
import { ApiError, upstream } from './http.js';

const BASE = 'https://www.eurex.com';

export const PRODUCTS = {
  FDAX: {
    id: '34642',
    name: 'DAX Futures',
    underlying: 'DAX',
    currency: 'EUR',
    fragment: '/ex-en/markets/idx/dax/34642',
    page: '/ex-en/markets/idx/dax/DAX-Futures-139902',
  },
  FESX: {
    id: '34652',
    name: 'EURO STOXX 50 Index Futures',
    underlying: 'EURO STOXX 50',
    currency: 'EUR',
    fragment: '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/34652',
    page: '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Futures-160088',
  },
  FGBL: {
    id: '34656',
    name: 'Euro-Bund Futures',
    underlying: 'Euro-Bund',
    currency: 'EUR',
    decimals: 2,
    fragment: '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/34656',
    page: '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-Bund-Futures-137298',
  },
};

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

/** GET /api/market/eurex/futures/{product} */
export async function futures(code) {
  const product = PRODUCTS[String(code).toUpperCase()];
  if (!product) {
    const known = Object.keys(PRODUCTS).join(', ');
    throw new ApiError(404, 'unknown-product', `unknown product ${code}; known: ${known}`);
  }
  const [html, stats] = await Promise.all([
    upstream(`${BASE}${product.fragment}!fullOrderBook`, 60, { accept: 'text/html' }),
    upstream(`${BASE}/api/v1/overallstatistics/${product.id}?filtertype=overview`, 600, { accept: 'application/json', as: 'json' }),
  ]);
  const book = parseOrderBook(html);
  const scale = 10 ** (product.decimals ?? 1);
  const round = (n) => (n == null ? null : Math.round(n * scale) / scale);
  const settle = {};
  (stats.dataRows || []).forEach((r) => {
    settle[`${String(r.date).slice(0, 4)}-${String(r.date).slice(4, 6)}`] = round(r.dSettle || null);
  });
  const expiries = book.rows.map((r) => {
    const known = r.last != null && r.changePercent != null;
    const prev = known ? r.last / (1 + r.changePercent / 100) : null;
    return {
      ...r,
      change: prev == null ? null : round(r.last - prev),
      settlement: settle[r.expiry] ?? null,
    };
  });
  return {
    body: {
      product: String(code).toUpperCase(),
      name: product.name,
      currency: product.currency,
      underlying: product.underlying,
      url: `${BASE}${product.page}`,
      expiries,
    },
    meta: {
      source: 'Eurex (www.eurex.com)', asOf: book.time, delayMinutes: 15, mock: false,
    },
    maxAge: 30,
  };
}
