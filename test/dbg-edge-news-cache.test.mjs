import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { newsCacheKey, newsWindows, cacheAge } from '../tools/workers/dbg-edge/src/api/news-cache.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const u = (q) => new URL(`https://eurex.goeslive.today/api/news${q}`);

test('newsCacheKey: one key per source and language (since order 91 not per limit), whatever the spelling', () => {
  assert.equal(newsCacheKey(u('?source=eurex-circulars&limit=5&lang=en')), newsCacheKey(u('?lang=en&limit=5&source=eurex-circulars&cb=1')));
  assert.equal(newsCacheKey(u('')), newsCacheKey(u('?source=all&limit=10&lang=en')), 'the defaults');
  assert.equal(newsCacheKey(u('?source=eurex-circulars&limit=5')), newsCacheKey(u('?source=eurex-circulars&limit=6')), 'see dbg-edge-news-cache-limits.test.mjs');
  assert.notEqual(newsCacheKey(u('?source=dbg-press&lang=de')), newsCacheKey(u('?source=dbg-press&lang=en')));
});

test('newsWindows: public lists fresh 5 min and served stale up to 30 min more; with feed imports 15 s, never stale', () => {
  assert.deepEqual(newsWindows(u('?source=eurex-circulars')), { freshMs: 300000, staleMs: 1800000 });
  assert.deepEqual(newsWindows(u('?source=dbg-press&lang=de')), { freshMs: 300000, staleMs: 1800000 });
  assert.deepEqual(newsWindows(u('?source=feeds')), { freshMs: 15000, staleMs: 0 });
  assert.deepEqual(newsWindows(u('?source=all')), { freshMs: 15000, staleMs: 0 }, 'all includes the feed imports');
  assert.deepEqual(newsWindows(u('')), { freshMs: 15000, staleMs: 0 });
});

test('cacheAge: fresh, stale or expired', () => {
  const w = { freshMs: 300000, staleMs: 1800000 };
  assert.equal(cacheAge(1000, 1000 + 299000, w), 'fresh');
  assert.equal(cacheAge(1000, 1000 + 301000, w), 'stale');
  assert.equal(cacheAge(1000, 1000 + 2100000, w), 'stale');
  assert.equal(cacheAge(1000, 1000 + 2100001, w), 'expired');
  assert.equal(cacheAge(1000, 1000 + 16000, { freshMs: 15000, staleMs: 0 }), 'expired');
  assert.equal(cacheAge(null, 5, w), 'expired');
});

/* the news cache (src/api/news-cache.js): a Map with the Cache API's match and put, and a clock */
function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
}

test('GET /api/news: the last good answer is served while a fresh one is fetched in the background; never older than 35 min', async () => {
  let now = Date.parse('2026-12-01T08:00:00Z');
  let upstream = 0;
  let slow = false;
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('eurex.com')) {
      upstream += 1;
      if (slow) await new Promise((r) => { setTimeout(r, 200); });
      return new Response(fixture('eurex-circulars.html'));
    }
    return new Response('x', { status: 404 });
  };
  const env = { ORIGINS: 'eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live', NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now };
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };
  const get = async () => {
    const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=eurex-circulars&limit=5&lang=en'), env, ctx);
    return { res, body: await res.json() };
  };
  const first = await get();
  assert.equal(first.res.headers.get('x-news-cache'), 'miss');
  await Promise.all(waits.splice(0));
  const asOf = first.body.meta.asOf;
  now += 60000;
  const second = await get();
  assert.equal(second.res.headers.get('x-news-cache'), 'fresh');
  assert.equal(upstream, 1);
  now += 10 * 60000; // 11 min after the first fetch: stale
  slow = true;
  const started = Date.now();
  const third = await get();
  assert.ok(Date.now() - started < 150, 'answered without waiting for the upstream');
  assert.equal(third.res.headers.get('x-news-cache'), 'stale');
  assert.equal(third.body.meta.asOf, asOf, 'the source line keeps the time of the data');
  assert.equal(waits.length, 1, 'refreshed in the background');
  await Promise.all(waits.splice(0));
  assert.equal(upstream, 2);
  const fourth = await get();
  assert.equal(fourth.res.headers.get('x-news-cache'), 'fresh');
  assert.notEqual(fourth.body.meta.asOf, asOf);
  now += 40 * 60000; // past fresh and stale: fetched again before answering
  const fifth = await get();
  assert.equal(fifth.res.headers.get('x-news-cache'), 'miss');
  assert.equal(upstream, 3);
});

test('GET /api/news with the feed imports is cached 15 s and never served stale; errors are not kept', async () => {
  let now = Date.parse('2026-12-01T08:00:00Z');
  globalThis.fetch = async () => new Response('nope', { status: 500 });
  const env = { ORIGINS: 'eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live', NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now };
  const ctx = { waitUntil() {} };
  const bad = await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=eurex-circulars'), env, ctx);
  assert.equal(bad.status, 502);
  assert.equal(env.NEWS_CACHE.store.size, 0, 'a failed answer is not cached');
  globalThis.fetch = async (req) => new Response((typeof req === 'string' ? req : req.url).includes('eurex.com') ? fixture('eurex-circulars.html') : '');
  const IMPORTS = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) };
  const fenv = { ...env, IMPORTS };
  await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=feeds'), fenv, ctx);
  now += 20000;
  const later = await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=feeds'), fenv, ctx);
  assert.equal(later.headers.get('x-news-cache'), 'miss', '20 s later: fetched again, not stale');
});
