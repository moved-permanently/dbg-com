import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseOrderBook, berlinToIso } from '../tools/workers/dbg-edge/src/api/eurex.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const env = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, init });
    return respond(url, init);
  };
  return calls;
}

test('berlinToIso turns Eurex local time into UTC (winter and summer)', () => {
  assert.equal(berlinToIso('2026-11-30T18:03:51'), '2026-11-30T17:03:51.000Z');
  assert.equal(berlinToIso('2026-07-01T10:00:00'), '2026-07-01T08:00:00.000Z');
});

test('parseOrderBook reads every expiry of the Eurex order book fragment', () => {
  const book = parseOrderBook(fixture('eurex-fdax-fullorderbook.html'));
  assert.equal(book.time, '2026-11-30T17:03:51.000Z');
  assert.equal(book.rows.length, 12);
  assert.deepEqual(book.rows[0], {
    expiry: '2026-12', bidSize: 2, bid: 25465, ask: 25467, askSize: 2, last: 25466, changePercent: -0.35, volume: 17131, openInterest: 38178,
  });
  assert.equal(book.rows[3].bid, null);
  assert.equal(book.rows[3].last, 26214);
});

test('GET /api/market/eurex/futures/FDAX: quotes with settlement, delayed, CORS', async () => {
  const calls = withFetch((url) => {
    if (url.includes('!fullOrderBook')) return new Response(fixture('eurex-fdax-fullorderbook.html'), { headers: { 'content-type': 'text/html' } });
    if (url.includes('/overallstatistics/34642')) return new Response(fixture('eurex-fdax-overallstatistics.json'), { headers: { 'content-type': 'application/json' } });
    return new Response('nope', { status: 500 });
  });
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/FDAX'), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.ok(calls.every((c) => c.url.startsWith('https://www.eurex.com/')));
  const body = await res.json();
  assert.equal(body.product, 'FDAX');
  assert.equal(body.currency, 'EUR');
  const dec = body.expiries[0];
  assert.equal(dec.expiry, '2026-12');
  assert.equal(dec.settlement, 25471);
  assert.equal(dec.last, 25466);
  assert.equal(dec.changePercent, -0.35);
  assert.equal(dec.change, -89.4);
  assert.equal(body.meta.delayMinutes, 15);
  assert.equal(body.meta.mock, false);
  assert.equal(body.meta.asOf, '2026-11-30T17:03:51.000Z');
  assert.match(body.meta.source, /Eurex/);
  assert.equal(typeof body.meta.tookMs, 'number');
});

test('GET /api/market/eurex/futures/FGBL: Euro-Bund futures with two decimals', async () => {
  const calls = withFetch((url) => {
    if (url.includes('/government-bonds/34656!fullOrderBook')) return new Response(fixture('eurex-fgbl-fullorderbook.html'), { headers: { 'content-type': 'text/html' } });
    if (url.includes('/overallstatistics/34656')) return new Response(fixture('eurex-fgbl-overallstatistics.json'), { headers: { 'content-type': 'application/json' } });
    return new Response('nope', { status: 500 });
  });
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/FGBL'), env);
  assert.equal(res.status, 200);
  assert.ok(calls.every((c) => c.url.startsWith('https://www.eurex.com/')));
  const body = await res.json();
  assert.equal(body.product, 'FGBL');
  assert.equal(body.name, 'Euro-Bund Futures');
  assert.equal(body.currency, 'EUR');
  assert.match(body.url, /Euro-Bund-Futures-137298$/);
  const dec = body.expiries[0];
  assert.equal(dec.expiry, '2026-12');
  assert.equal(dec.last, 123.26);
  assert.equal(dec.changePercent, 0.29);
  assert.equal(dec.change, 0.36);
  assert.equal(dec.settlement, 123.07);
  assert.equal(dec.volume, 1338012);
  assert.equal(dec.openInterest, 1544676);
  assert.equal(body.expiries.length, 3);
  assert.equal(body.meta.delayMinutes, 15);
});

test('unknown products and unknown /api paths answer 404 JSON; other methods 405', async () => {
  withFetch(() => new Response('x'));
  const p = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/NOPE'), env);
  assert.equal(p.status, 404);
  assert.equal((await p.json()).error, 'unknown-product');
  const u = await worker.fetch(new Request('https://eurex.goeslive.today/api/nothing'), env);
  assert.equal(u.status, 404);
  assert.equal((await u.json()).error, 'not-found');
  const m = await worker.fetch(new Request('https://eurex.goeslive.today/api/news', { method: 'DELETE' }), env);
  assert.equal(m.status, 405);
});

test('CORS preflight for /api', async () => {
  withFetch(() => new Response('x'));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news', { method: 'OPTIONS' }), env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('access-control-allow-methods'), /GET/);
});

test('an upstream failure becomes a 502 JSON answer, not an exception', async () => {
  withFetch(() => new Response('down', { status: 503 }));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/market/eurex/futures/FESX'), env);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, 'upstream');
});
