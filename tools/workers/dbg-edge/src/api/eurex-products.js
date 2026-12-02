/**
 * The Eurex futures products of /api/market/eurex/futures/{product} (order 126): read from a DA
 * sheet on dbg-eurex (env EUREX_PRODUCTS_SHEET, the published /data/eurex-products.json), one
 * row per product: code, id, name, underlying, currency, decimals, fragment, page. Adding a
 * product is a row in the sheet, no code. The three products below (FDAX, FESX, FGBL) are the
 * fallback while the sheet was never read, cannot be read, or holds no valid row.
 *
 * The sheet is untrusted input: every row is checked (code, numeric id, plain text, currency,
 * decimals 0-4) and fragment and page must be plain paths under /ex-en/ (validPath), so a row
 * can only point at a www.eurex.com page (the base is fixed in eurex.js, and every request still
 * goes through the outbound allowlist). A row that fails a check is left out; the first row of a
 * code wins; at most MAX_PRODUCTS rows count.
 *
 * Read once per SHEET_TTL_S per isolate (concurrent requests share one read), through upstream()
 * (Cloudflare's cache for the same period); an unreadable sheet keeps the last good list and is
 * asked again after RETRY_S, not on every request.
 * Unit tests: test/dbg-edge-eurex-products.test.mjs.
 */
import { upstream } from './http.js';

/**
 * The fallback products (order 126): the live list comes from the DA sheet (productList);
 * these three answer while the sheet was never read, cannot be read or holds no valid row
 */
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

export const SHEET_TTL_S = 300;
const MAX_PRODUCTS = 200;
const MAX_PATH = 240;

/** a www path under /ex-en/ (fragment or page), nothing that could leave it */
export function validPath(path) {
  if (typeof path !== 'string' || path.length > MAX_PATH) return false;
  if (!/^\/ex-en\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/.test(path)) return false;
  return !path.split('/').some((seg) => seg === '.' || seg === '..');
}

const TEXT = /^[^<>\u0000-\u001f\u007f]{1,120}$/; // eslint-disable-line no-control-regex

const keyOf = (k) => String(k).trim().toLowerCase();

/** one sheet row as a product, or the reason it is left out */
function product(raw) {
  const r = Object.fromEntries(Object.entries(raw || {}).map(([k, v]) => [keyOf(k), String(v ?? '').trim()]));
  const code = (r.code || '').toUpperCase();
  if (!/^[A-Z][A-Z0-9]{2,5}$/.test(code)) return { code, reason: 'code: 3 to 6 letters and digits' };
  if (!/^\d{1,10}$/.test(r.id || '')) return { code, reason: 'id: the www product id, digits' };
  if (!TEXT.test(r.name || '')) return { code, reason: 'name: plain text, up to 120 characters' };
  const underlying = r.underlying || r.name;
  if (!TEXT.test(underlying)) return { code, reason: 'underlying: plain text, up to 120 characters' };
  const currency = (r.currency || 'EUR').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { code, reason: 'currency: three letters' };
  const decimals = r.decimals === '' || r.decimals == null ? 1 : Number(r.decimals);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) return { code, reason: 'decimals: 0 to 4' };
  if (!validPath(r.fragment)) return { code, reason: 'fragment: a www path under /ex-en/' };
  if (!validPath(r.page)) return { code, reason: 'page: a www path under /ex-en/' };
  return {
    code,
    product: {
      id: r.id, name: r.name, underlying, currency, decimals, fragment: r.fragment, page: r.page,
    },
  };
}

/** the sheet's products by code, and the rows left out with their reason */
export function productRows(sheet) {
  const products = {};
  const skipped = [];
  const rows = Array.isArray(sheet?.data) ? sheet.data : [];
  rows.forEach((raw, i) => {
    const { code, product: p, reason } = product(raw);
    if (i >= MAX_PRODUCTS) { skipped.push({ code, reason: `more than ${MAX_PRODUCTS} rows` }); return; }
    if (!p) { skipped.push({ code, reason }); return; }
    if (products[code]) { skipped.push({ code, reason: 'a second row for the code' }); return; }
    products[code] = p;
  });
  return { products, skipped };
}

const RETRY_S = 30; // after a failed read, the next attempt
let cache = null; // { at, products } of the last good read
let failedAt = 0; // the last failed read
let reading = null; // the read in flight, shared

/** for tests: forget the list read */
export function resetProducts() {
  cache = null;
  failedAt = 0;
  reading = null;
}

/** the product list: the sheet's when set and readable, else the last good one, else the code's */
export async function productList(env, now = Date.now()) {
  const url = env?.EUREX_PRODUCTS_SHEET;
  if (!url) return PRODUCTS;
  if (cache && now - cache.at < SHEET_TTL_S * 1000) return cache.products;
  // a read failed a moment ago: no new read for RETRY_S (the sheet's host is not asked per request)
  if (now - failedAt < RETRY_S * 1000) return cache ? cache.products : PRODUCTS;
  if (!reading) {
    reading = (async () => {
      try {
        const { products } = productRows(await upstream(url, SHEET_TTL_S, { accept: 'application/json', as: 'json' }));
        if (Object.keys(products).length) cache = { at: now, products };
        else failedAt = now;
      } catch (e) {
        // unreadable: the last good list stays (stale), or the fallback below
        failedAt = now;
      } finally {
        reading = null;
      }
    })();
  }
  await reading;
  return cache ? cache.products : PRODUCTS;
}
