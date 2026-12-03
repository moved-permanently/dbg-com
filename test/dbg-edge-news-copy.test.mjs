/* order 180: /api/news answers at once on a cache miss. The Cache API is per Cloudflare data
   center, so a list cached in one is a miss in the next (and an unpopular entry may be evicted
   early); a miss read www's list pages while the visitor waited (3.3-6.4 s, 7-19 s from far data
   centers). Each computed answer is now also kept in D1 (EU jurisdiction, the same everywhere):
   a data center without the entry serves that copy at once when it is at most COPY_MAX_STALE_MS
   old, keeps it in its own cache, and refreshes it in the background when it is older than the
   fresh window. The answer keeps its own meta (asOf, total, partial): its age stays truthful.
   Lists with the feed imports (never served stale) never use the copy. Invented items. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  cachedNews, copyState, COPY_MAX_STALE_MS,
} from '../tools/workers/dbg-edge/src/api/news-cache.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (l) => Promise.all(l.map((s) => s.run())), sql: db };
}
function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
}
const U = new URL('https://deutsche-boerse.goeslive.today/api/news?source=dbg-voting-rights&limit=300&lang=de');
const body = (n, asOf, partial = false) => JSON.stringify({
  items: Array.from({ length: n }, (_, i) => ({ title: `Testdaten ${i}` })), total: 285, more: true, meta: { asOf, ...(partial ? { partial: true } : {}) },
});

test('copyState: fresh within the fresh window, stale up to COPY_MAX_STALE_MS, else expired', () => {
  assert.equal(COPY_MAX_STALE_MS, 6 * 3600000);
  const w = { freshMs: 300000 };
  assert.equal(copyState(1000, 1000 + 299000, w), 'fresh');
  assert.equal(copyState(1000, 1000 + 301000, w), 'stale');
  assert.equal(copyState(1000, 1000 + COPY_MAX_STALE_MS, w), 'stale');
  assert.equal(copyState(1000, 1000 + COPY_MAX_STALE_MS + 1, w), 'expired');
  assert.equal(copyState(null, 5, w), 'expired');
});

test('cachedNews: a data center without the entry serves the D1 copy at once (meta as computed), keeps it, refreshes a stale one in the background', async () => {
  let now = Date.parse('2026-12-03T14:00:00Z');
  const db = d1();
  let computes = 0;
  let next = () => body(285, new Date(now).toISOString());
  const compute = async () => {
    computes += 1;
    return new Response(next(), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
  };
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };
  const env = (cache) => ({ NEWS_CACHE: cache, NEWS_CLOCK: () => now, IMPORTS: db });
  // Frankfurt computes (a miss) and keeps the copy
  const fra = await cachedNews(U, env(fakeCache()), compute, ctx);
  assert.equal(fra.headers.get('x-news-cache'), 'miss');
  assert.equal(computes, 1);
  await Promise.all(waits.splice(0));
  // São Paulo, 2 minutes later: no entry there, the copy at once, no www read
  now += 120000;
  const gru = fakeCache();
  const a = await cachedNews(U, env(gru), compute, ctx);
  assert.equal(a.headers.get('x-news-cache'), 'copy');
  assert.equal(computes, 1);
  const aj = await a.json();
  assert.equal(aj.meta.asOf, '2026-12-03T14:00:00.000Z', 'the age stays truthful');
  assert.equal(aj.items.length, 285);
  assert.equal(gru.store.size, 1, 'kept in that data center');
  // the next request there is a plain hit
  assert.equal((await cachedNews(U, env(gru), compute, ctx)).headers.get('x-news-cache'), 'fresh');
  // Singapore, 20 minutes after the copy: served at once, refreshed in the background
  now += 18 * 60000;
  const b = await cachedNews(U, env(fakeCache()), compute, ctx);
  assert.equal(b.headers.get('x-news-cache'), 'copy-stale');
  assert.equal((await b.json()).meta.asOf, '2026-12-03T14:00:00.000Z');
  await Promise.all(waits.splice(0));
  assert.equal(computes, 2, 'one refresh in the background');
  const row = db.sql.prepare('SELECT stored_at FROM news_copy').get();
  assert.equal(row.stored_at, now, 'the copy is the refreshed one');
  // a partial refresh never replaces the fuller copy
  now += 10 * 60000;
  next = () => body(10, new Date(now).toISOString(), true);
  await cachedNews(U, env(fakeCache()), compute, ctx);
  await Promise.all(waits.splice(0));
  const kept = db.sql.prepare('SELECT text FROM news_copy').get();
  assert.equal(JSON.parse(kept.text).items.length, 285);
  // a copy older than COPY_MAX_STALE_MS: the visitor waits for www, as before
  now += COPY_MAX_STALE_MS + 60000;
  next = () => body(285, new Date(now).toISOString());
  const c = await cachedNews(U, env(fakeCache()), compute, ctx);
  assert.equal(c.headers.get('x-news-cache'), 'miss');
});

test('cachedNews: the lists with the feed imports (never served stale) never use the copy; without D1 nothing changes', async () => {
  let now = Date.parse('2026-12-03T14:00:00Z');
  const db = d1();
  let computes = 0;
  const compute = async () => { computes += 1; return new Response(body(5, new Date(now).toISOString()), { headers: { 'content-type': 'application/json' } }); };
  const all = new URL('https://deutsche-boerse.goeslive.today/api/news?source=all&limit=10');
  await cachedNews(all, { NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now, IMPORTS: db }, compute);
  now += 5000;
  const r = await cachedNews(all, { NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now, IMPORTS: db }, compute);
  assert.equal(r.headers.get('x-news-cache'), 'miss');
  assert.equal(computes, 2);
  const noD1 = await cachedNews(U, { NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now }, compute);
  assert.equal(noD1.headers.get('x-news-cache'), 'miss');
});
