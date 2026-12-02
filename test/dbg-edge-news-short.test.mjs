/* order 121: an IR list answered short (10 of 285) where a location's further-page reads run out of time */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { readPagedList, IR_PAGING } from '../tools/workers/dbg-edge/src/api/news.js';
import { betterEntry, cachedNews, cutNews } from '../tools/workers/dbg-edge/src/api/news-cache.js';

const NOW = Date.parse('2026-12-02T00:20:00Z');
const LIST = 'https://www.deutsche-boerse.com/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings';
const ACTION = '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings/3384616!search';
const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' });
const page = (days) => `<html><body><form class="hits-sl-header" action="${ACTION}"></form>
  <h1 class="hits-sl-result-count">285 results</h1>
  ${days.map((d, i) => `<div class="search-result-hit"><p class="search-hit-teaser-date">${fmt(d)}</p>
  <a class="search-hit-download-title" href="/dbg-en/ir/vr-${d.getTime()}-${i}">Notification ${fmt(d)}</a></div>`).join('')}</body></html>`;
const days = (n, from = 0, step = 9) => Array.from({ length: n }, (_, i) => new Date(NOW - (from + i * step) * 86400000));
/** www: 109 notifications in 3 years, pages of 50 */
const PAGES = [days(50), days(50, 450), days(9, 900)];

const body = (n, partial) => JSON.stringify({
  items: Array.from({ length: n }, (_, i) => ({ title: `t${i}` })), total: 285, more: true, meta: { asOf: 'x', ...(partial ? { partial: true } : {}) },
});

test('betterEntry: a partial refresh with fewer items does not replace a fuller entry of the same list', () => {
  assert.equal(betterEntry(body(109, false), body(10, true)), 'previous', 'complete 109 beats partial 10');
  assert.equal(betterEntry(body(100, true), body(10, true)), 'previous', 'partial 100 beats partial 10');
  assert.equal(betterEntry(body(100, true), body(109, false)), 'next', 'complete beats partial');
  assert.equal(betterEntry(body(109, false), body(108, false)), 'next', 'a complete answer always replaces (an entry may be gone on www)');
  assert.equal(betterEntry(body(10, true), body(50, true)), 'next');
  assert.equal(betterEntry(null, body(10, true)), 'next', 'nothing stored');
  assert.equal(betterEntry('not json', body(10, true)), 'next');
});

test('readPagedList: the time budget can be given (a background refresh has more time)', async () => {
  let t = 0;
  const clock = () => t;
  const fetchPage = async (url) => {
    t += 3000; // a slow location: 3 s a page
    if (url === LIST) return page(PAGES[0].slice(0, 10));
    return page(PAGES[Number(new URL(url).searchParams.get('pageNum'))] || []);
  };
  const short = await readPagedList('dbg-voting-rights', 'en', { now: NOW, fetchPage, clock });
  assert.equal(short.partial, true, `the default ${IR_PAGING.budgetMs} ms run out`);
  assert.ok(short.items.length < 109);
  t = 0;
  const full = await readPagedList('dbg-voting-rights', 'en', {
    now: NOW, fetchPage, clock, budgetMs: 20000,
  });
  assert.deepEqual([full.partial, full.items.length], [false, 109]);
});

test('cachedNews: a refresh in the background asks for the longer budget', async () => {
  const store = new Map();
  const cache = {
    match: async (id) => store.get(id)?.clone(),
    put: async (id, res) => { store.set(id, res.clone()); },
  };
  let now = NOW;
  const asked = [];
  const compute = async (opts = {}) => {
    asked.push(Boolean(opts.background));
    return new Response(body(109, false), { headers: { 'content-type': 'application/json' } });
  };
  const env = { NEWS_CACHE: cache, NEWS_CLOCK: () => now };
  const url = new URL('https://deutsche-boerse.goeslive.today/api/news?source=dbg-voting-rights&lang=en&limit=300');
  const waits = [];
  await cachedNews(url, env, compute, { waitUntil: (p) => waits.push(p) });
  now += 6 * 60000;
  await cachedNews(url, env, compute, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual(asked, [false, true], 'the miss in the foreground, the stale refresh in the background');
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('GET /api/news: a refresh that runs out of time keeps the full list; a short answer says partial and more', async () => {
  const realNow = Date.now;
  let wwwFails = false;
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('query-index.json')) return Response.json({ data: [] });
    if (url.includes(`${ACTION}?`)) {
      if (wwwFails) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      return new Response(page(PAGES[Number(new URL(url).searchParams.get('pageNum'))] || []));
    }
    if (url.startsWith(LIST)) return new Response(page(PAGES[0].slice(0, 10)));
    return new Response('', { status: 404 });
  };
  const store = new Map();
  let now = NOW;
  Date.now = () => now;
  const env = {
    ORIGINS,
    NEWS_CACHE: { match: async (id) => store.get(String(id))?.clone(), put: async (id, res) => { store.set(String(id), res.clone()); } },
    NEWS_CLOCK: () => now,
  };
  try {
    const waits = [];
    const get = async () => {
      const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=dbg-voting-rights&lang=en&limit=300'), env, { waitUntil: (p) => waits.push(p) });
      return { state: res.headers.get('x-news-cache'), body: await res.json() };
    };
    const first = await get();
    assert.deepEqual([first.state, first.body.items.length, first.body.meta.partial], ['miss', 109, undefined]);
    now += 6 * 60000; // stale: the next request refreshes in the background, and www's search pages now fail
    wwwFails = true;
    const second = await get();
    await Promise.all(waits.splice(0));
    assert.equal(second.body.items.length, 109, 'served from the cache');
    const third = await get();
    await Promise.all(waits.splice(0));
    assert.deepEqual([third.state, third.body.items.length], ['stale', 109], 'the failed refresh (10, partial) did not replace the 109');
    now += 40 * 60000; // past the stale window: a miss, and the short answer it gets says so
    const late = await get();
    assert.deepEqual([late.state, late.body.items.length, late.body.meta.partial, late.body.more, late.body.total], ['miss', 10, true, true, 285]);
    const cut = JSON.parse(cutNews(JSON.stringify(late.body), new URL('https://x/api/news?source=dbg-voting-rights&limit=3')));
    assert.deepEqual([cut.items.length, cut.meta.partial, cut.more], [3, true, true], 'cut to a widget\'s limit: still partial, still more');
  } finally {
    Date.now = realNow;
  }
});
