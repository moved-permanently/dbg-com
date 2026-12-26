/* order 126: the Eurex products of /api/market/eurex/futures from a DA sheet, the code's three as fallback */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  validPath, productRows, productList, resetProducts, SHEET_TTL_S,
} from '../tools/workers/dbg-edge/src/api/eurex-products.js';
import { PRODUCTS } from '../tools/workers/dbg-edge/src/api/eurex.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const SHEET = 'https://main--dbg-eurex--moved-permanently.aem.live/data/eurex-products.json';
const env = {
  ORIGINS: 'eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  EUREX_PRODUCTS_SHEET: SHEET,
};

const row = (over = {}) => ({
  code: 'FBEU',
  id: '4663130',
  name: 'Euro-EU Bond Futures',
  underlying: 'Euro-EU Bond',
  currency: 'EUR',
  decimals: '2',
  fragment: '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/4663130',
  page: '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-EU-Bond-Futures-4663136',
  ...over,
});
const sheet = (rows) => ({
  total: rows.length, offset: 0, limit: rows.length, data: rows, ':type': 'sheet',
});

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    return respond(url, init);
  };
  return calls;
}

beforeEach(() => resetProducts());

test('validPath: a www path under /ex-en/, nothing that could leave it', () => {
  assert.equal(validPath('/ex-en/markets/idx/dax/34642'), true);
  assert.equal(validPath('/ex-en/markets/idx/dax/DAX-Futures-139902'), true);
  assert.equal(validPath('/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-EU-Bond-Futures-4663136'), true);
  for (const bad of [
    '', null, undefined, 42, '/ex-de/markets/idx/dax/34642', '/ec-en/clear/x', 'ex-en/markets', '/ex-en', '/ex-en/',
    '/ex-en/../admin', '/ex-en/a/../../b', '/ex-en/%2e%2e/x', '/ex-en/a//b', '//evil.example/ex-en/x', 'https://evil.example/ex-en/x',
    '/ex-en/a?x=1', '/ex-en/a#b', '/ex-en/a!fullOrderBook', '/ex-en/a b', '/ex-en/a\\b', '/ex-en/a\nb', `/ex-en/${'a'.repeat(300)}`,
  ]) assert.equal(validPath(bad), false, String(bad));
});

test('productRows: the sheet\'s rows by product code, typed and defaulted', () => {
  const { products, skipped } = productRows(sheet([row(), row({
    code: ' fdax ', id: '34642', name: 'DAX Futures', underlying: 'DAX', decimals: '', currency: '', fragment: '/ex-en/markets/idx/dax/34642', page: '/ex-en/markets/idx/dax/DAX-Futures-139902',
  })]));
  assert.deepEqual(Object.keys(products), ['FBEU', 'FDAX']);
  assert.deepEqual(products.FBEU, {
    id: '4663130', name: 'Euro-EU Bond Futures', underlying: 'Euro-EU Bond', currency: 'EUR', decimals: 2,
    fragment: '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/4663130',
    page: '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-EU-Bond-Futures-4663136',
  });
  assert.equal(products.FDAX.decimals, 1, 'no decimals: one, as the code\'s default');
  assert.equal(products.FDAX.currency, 'EUR', 'no currency: EUR');
  assert.deepEqual(skipped, []);
});

test('productRows: rows that fail a check are left out and named; the first row of a code wins', () => {
  const { products, skipped } = productRows(sheet([
    row({ code: 'FBEU' }),
    row({ code: 'FBEU', name: 'second' }),
    row({ code: 'X', id: '1' }),
    row({ code: 'FOAT', id: '12a' }),
    row({ code: 'FBTP', fragment: '/ex-en/../../admin' }),
    row({ code: 'FGBM', page: 'https://evil.example/ex-en/x' }),
    row({ code: 'FGBS', currency: 'euro' }),
    row({ code: 'FGBX', decimals: '9' }),
    row({ code: 'FSMI', name: '' }),
    row({ code: 'FSMX', name: '<script>alert(1)</script>' }),
  ]));
  assert.deepEqual(Object.keys(products), ['FBEU']);
  assert.equal(products.FBEU.name, 'Euro-EU Bond Futures');
  assert.deepEqual(skipped.map((s) => s.code), ['FBEU', 'X', 'FOAT', 'FBTP', 'FGBM', 'FGBS', 'FGBX', 'FSMI', 'FSMX']);
  assert.ok(skipped.every((s) => s.reason), 'each with its reason');
});

test('productRows: no sheet, no rows, or a sheet that is no sheet: nothing', () => {
  for (const s of [null, undefined, {}, { data: 'x' }, sheet([]), []]) assert.deepEqual(productRows(s).products, {});
  assert.equal(productRows(sheet(Array.from({ length: 300 }, (_, i) => row({ code: `F${String(i).padStart(3, '0')}` })))).skipped.length, 100, 'at most 200 products');
});

test('productList: without EUREX_PRODUCTS_SHEET the code\'s three, nothing fetched', async () => {
  const calls = withFetch(() => new Response('x'));
  assert.deepEqual(await productList({}), PRODUCTS);
  assert.equal(calls.length, 0);
});

test('productList: the sheet, read once per cache period', async () => {
  const calls = withFetch(() => Response.json(sheet([row()])));
  const now = Date.now();
  assert.deepEqual(Object.keys(await productList(env, now)), ['FBEU']);
  await productList(env, now + (SHEET_TTL_S - 1) * 1000);
  assert.equal(calls.length, 1, 'one read of the sheet');
  assert.equal(calls[0], SHEET);
  await productList(env, now + (SHEET_TTL_S + 1) * 1000);
  assert.equal(calls.length, 2, 'read again after the period');
});

test('productList: a read whose request has ended holds no other request', async () => {
  let reads = 0;
  withFetch(() => { reads += 1; return reads === 1 ? new Promise(() => {}) : Response.json(sheet([row()])); });
  productList(env);
  const second = await Promise.race([productList(env), new Promise((r) => { setTimeout(() => r(null), 200); })]);
  assert.deepEqual(Object.keys(second || {}), ['FBEU'], 'from a read of its own');
});

test('productList: an unreadable sheet keeps the last good list; never read: the code\'s three', async () => {
  withFetch(() => new Response('down', { status: 503 }));
  assert.deepEqual(await productList(env), PRODUCTS, 'never read');
  resetProducts();
  withFetch(() => Response.json(sheet([row()])));
  const now = Date.now();
  await productList(env, now);
  withFetch(() => new Response('down', { status: 503 }));
  assert.deepEqual(Object.keys(await productList(env, now + (SHEET_TTL_S + 1) * 1000)), ['FBEU'], 'stale on error');
  resetProducts();
  withFetch(() => Response.json(sheet([row({ fragment: '/x' })])));
  assert.deepEqual(await productList(env), PRODUCTS, 'a sheet without one valid row');
});

test('GET /api/market/eurex/futures/FBEU: a product from the sheet, its book from its own fragment on www', async () => {
  const calls = withFetch((url) => {
    if (url === SHEET) return Response.json(sheet([row()]));
    if (url.endsWith('/government-bonds/4663130!fullOrderBook')) return new Response(fixture('eurex-fgbl-fullorderbook.html'), { headers: { 'content-type': 'text/html' } });
    if (url.includes('/overallstatistics/4663130')) return new Response(fixture('eurex-fgbl-overallstatistics.json'), { headers: { 'content-type': 'application/json' } });
    return new Response('no', { status: 404 });
  });
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/fbeu'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.product, 'FBEU');
  assert.equal(body.name, 'Euro-EU Bond Futures');
  assert.equal(body.url, 'https://www.eurex.com/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-EU-Bond-Futures-4663136');
  assert.ok(body.expiries.length > 0);
  const www = calls.filter((u) => u.startsWith('https://www.eurex.com/'));
  assert.equal(www.length, 2, 'one order book and one statistics request, no other product');
  assert.equal(calls.length, 3, 'and the sheet');
});

test('GET /api/market/eurex/futures: a code the sheet does not list answers 404; FDAX not in the sheet is unknown too', async () => {
  const calls = withFetch((url) => (url === SHEET ? Response.json(sheet([row()])) : new Response('x')));
  const r = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/NOPE'), env);
  assert.equal(r.status, 404);
  const body = await r.json();
  assert.equal(body.error, 'unknown-product');
  assert.match(body.message, /known: FBEU/);
  const d = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/FDAX'), env);
  assert.equal(d.status, 404);
  assert.ok(calls.every((u) => u === SHEET), 'nothing asked of www for an unknown product');
});
