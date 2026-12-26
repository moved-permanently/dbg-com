/* order 65: when an upstream (www.eurex.com, www.deutsche-boerse.com) fails or hangs during the
   demo, the data APIs answer quickly, with the last good answer and its own age where there is one */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { upstream } from '../tools/workers/dbg-edge/src/api/http.js';
import { lastGoodKey, staleJson } from '../tools/workers/dbg-edge/src/api/last-good.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
}

/** fetch answers through `answer(url)`; 'hang' never answers (only the abort signal ends it) */
function withFetch(answer) {
  const calls = [];
  globalThis.fetch = (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    const a = answer(url);
    if (a !== 'hang') return Promise.resolve(a);
    return new Promise((resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
    });
  };
  return calls;
}

const STATS = 'https://www.eurex.com/api/v1/overallstatistics/34642?filtertype=overview';
const healthy = (url) => {
  if (url === STATS) return Response.json({ header: { underlyingClosingPrice: 24123.45 } });
  if (url.includes('/media/news-stories/')) return new Response(fixture(url.includes('/dbg-de/') ? 'dbg-press-de.html' : 'dbg-press-en.html'));
  return new Response('', { status: 404 });
};
const down = () => new Response('Service Unavailable', { status: 503 });

function env(extra = {}) {
  let now = Date.parse('2026-12-09T09:00:00Z');
  return {
    ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live',
    LAST_GOOD: fakeCache(),
    LAST_GOOD_CLOCK: () => now,
    tick: (ms) => { now += ms; },
    ...extra,
  };
}
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
async function get(e, path) {
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`), e, ctx);
  await Promise.all(waits.splice(0));
  return res;
}

test('upstream: an attempt that does not answer is given up after its timeout, then the retry; 502 within seconds', { timeout: 5000 }, async () => {
  const calls = withFetch(() => 'hang');
  const started = Date.now();
  await assert.rejects(
    upstream('https://www.eurex.com/ex-en/markets/idx/dax', 60, { timeoutMs: 50 }),
    (e) => e.status === 502 && e.code === 'upstream' && /did not answer within/.test(e.message),
  );
  assert.equal(calls.length, 2, 'one retry');
  assert.ok(Date.now() - started < 1000);
});

test('lastGoodKey: path and sorted query, so the same request finds its answer', () => {
  assert.equal(
    lastGoodKey(new URL('https://deutsche-boerse.goeslive.today/api/news?source=dbg-press&lang=de&limit=5')),
    'https://deutsche-boerse.goeslive.today/__last-good/api/news?lang=de&limit=5&source=dbg-press',
  );
});

test('staleJson: the stored answer marked stale, its own meta (asOf) kept', () => {
  const text = JSON.stringify({ last: 1, meta: { source: 'x', asOf: '2026-12-09T08:58:00Z' } });
  assert.deepEqual(JSON.parse(staleJson(text)), { last: 1, meta: { source: 'x', asOf: '2026-12-09T08:58:00Z', stale: true } });
  assert.equal(staleJson('not json'), null);
});

test('DAX simulation: Eurex down after a good answer -> the last good answer, marked stale, with its own asOf', async () => {
  const e = env();
  withFetch(healthy);
  const good = await get(e, '/api/market/index/DE0008469008');
  assert.equal(good.status, 200);
  const first = await good.json();
  assert.equal(first.meta.stale, undefined, 'a healthy answer is unchanged');
  assert.equal(good.headers.get('x-last-good'), null);
  e.tick(10 * 60000);
  withFetch(down);
  const res = await get(e, '/api/market/index/DE0008469008');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-last-good'), 'stale');
  assert.match(res.headers.get('cache-control'), /max-age=15\b/, 'the browser asks again soon');
  const body = await res.json();
  assert.equal(body.meta.stale, true);
  assert.equal(body.meta.asOf, first.meta.asOf, 'its age stays visible');
  assert.equal(body.last, first.last);
});

test('Eurex hangs instead of failing: the answer still comes, from the last good one', { timeout: 5000 }, async () => {
  const e = env({ UPSTREAM_TIMEOUT_MS: '50' });
  withFetch(healthy);
  assert.equal((await get(e, '/api/market/index/DE0008469008')).status, 200);
  withFetch(() => 'hang');
  const started = Date.now();
  const res = await get(e, '/api/market/index/DE0008469008');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).meta.stale, true);
  assert.ok(Date.now() - started < 2000);
});

test('no good answer yet, or older than 24 h: the error as before (the block shows its note)', async () => {
  const e = env();
  withFetch(down);
  const none = await get(e, '/api/market/index/DE0008469008');
  assert.equal(none.status, 502);
  assert.equal((await none.json()).error, 'upstream');
  withFetch(healthy);
  await get(e, '/api/market/index/DE0008469008');
  e.tick(24 * 3600000 + 60000);
  withFetch(down);
  assert.equal((await get(e, '/api/market/index/DE0008469008')).status, 502, 'a day-old answer is not served');
});

test('news: www.deutsche-boerse.com down once the news cache has expired -> the last good list, marked stale', async () => {
  const e = env();
  withFetch(healthy);
  const good = await (await get(e, '/api/news?source=dbg-press&limit=5&lang=de')).json();
  assert.equal(good.items.length, 5);
  e.tick(2 * 3600000); // past the news cache's 35 min (it has its own clock and store)
  withFetch(down);
  const res = await get(e, '/api/news?source=dbg-press&limit=5&lang=de');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => i.title), good.items.map((i) => i.title));
  assert.deepEqual([body.meta.stale, body.meta.asOf], [true, good.meta.asOf]);
});

test('RSS: the upstream down -> the last good feed (RSS, not an error page)', async () => {
  const e = env();
  withFetch(healthy);
  const good = await (await get(e, '/api/news.rss?source=dbg-press&lang=en')).text();
  withFetch(down);
  const res = await get(e, '/api/news.rss?source=dbg-press&lang=en');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/rss\+xml/);
  assert.equal(res.headers.get('x-last-good'), 'stale');
  assert.equal(await res.text(), good);
});

test('only the data APIs keep a last good answer: the import and search routes are not touched', async () => {
  const e = env();
  withFetch(healthy);
  await get(e, '/api/market/index/DE0008469008');
  assert.ok([...e.LAST_GOOD.store.keys()].every((k) => k.includes('/__last-good/api/market/')));
});

test('futures: an order book without a price row counts as a failed answer: one retry past the cache, then the last good quotes', async () => {
  const FUTURES = '/api/market/eurex/futures/FDAX';
  const EMPTY = '<div class="order-book"><table><tbody></tbody></table></div>';
  const book = () => new Response(fixture('eurex-fdax-fullorderbook.html'));
  const stats = () => new Response(fixture('eurex-fdax-overallstatistics.json'));
  const inits = [];
  const answer = (books) => {
    inits.length = 0;
    globalThis.fetch = async (req, init = {}) => {
      const url = typeof req === 'string' ? req : req.url;
      if (!url.includes('!fullOrderBook')) return url.includes('overallstatistics') ? stats() : new Response('', { status: 404 });
      inits.push(init);
      return books.length > 1 ? books.shift()() : books[0]();
    };
  };
  const e = env();
  // empty once: the retry skips Cloudflare's cache, where the empty answer may still be
  answer([() => new Response(EMPTY), book]);
  const good = await (await get(e, FUTURES)).json();
  assert.equal(good.expiries.length, 12);
  assert.equal(good.meta.stale, undefined);
  assert.equal(inits.length, 2);
  assert.equal(inits[1].cache, 'no-store');
  assert.equal(inits[1].cf, undefined, 'no cache settings beside no-store');
  // empty twice: the last good quotes, marked stale; the empty answer never becomes the last good one
  e.tick(10 * 60000);
  answer([() => new Response(EMPTY)]);
  for (let i = 0; i < 2; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await get(e, FUTURES);
    assert.equal(res.headers.get('x-last-good'), 'stale');
    // eslint-disable-next-line no-await-in-loop
    const body = await res.json();
    assert.equal(body.expiries.length, 12);
    assert.equal(body.meta.asOf, good.meta.asOf);
    e.tick(2 * 60000);
  }
  // no good answer yet: an error that says what was wrong, so the block shows its note
  const none = await get(env(), FUTURES);
  assert.equal(none.status, 502);
  assert.match((await none.json()).message, /without the expected content: www\.eurex\.com/);
});
