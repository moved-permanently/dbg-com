/**
 * Cache of /api/news (order 44): pages that list news (the Eurex circulars, /dbg-de/media) must
 * not wait for a slow upstream. Each answer is kept in the Cache API of the Cloudflare location:
 * - fresh for the time the answer says (5 min for the public lists, 15 s with the feed imports);
 * - after that, the public lists are served stale for at most 30 min more while one fresh answer
 *   is fetched in the background (ctx.waitUntil), so news is never more than 35 min old; answers
 *   with the feed imports are never served stale, so a new import shows within seconds;
 * - only 200 answers are kept. The answer keeps its own meta.asOf (when the data was read), so
 *   the source line under the list stays truthful about its age.
 * Headers: x-news-cache fresh | stale | miss. Unit tests: test/dbg-edge-news-cache.test.mjs.
 */

const LISTS = { freshMs: 5 * 60000, staleMs: 30 * 60000 };
const FEEDS = { freshMs: 15000, staleMs: 0 };

/** the normalized query: source, limit and language with their defaults, and the tag if set */
export function newsCacheKey(url) {
  const p = url.searchParams;
  const key = new URLSearchParams({
    source: p.get('source') || 'all',
    limit: String(Math.min(Math.max(Number(p.get('limit')) || 10, 1), 50)),
    lang: p.get('lang') === 'de' ? 'de' : 'en',
  });
  // the optional tag filter (eurex-news tag=Focus): in the key only when set, so the keys of
  // the lists without a tag stay as they were
  const tag = (p.get('tag') || '').trim().toLowerCase();
  if (tag) key.set('tag', tag);
  return key.toString();
}

/** how long an answer is fresh and how long it may be served stale after that */
export function newsWindows(url) {
  const source = url.searchParams.get('source') || 'all';
  return ['feeds', 'all'].includes(source) ? { ...FEEDS } : { ...LISTS };
}

/** fresh | stale | expired for an answer stored at storedAt (ms) */
export function cacheAge(storedAt, now, { freshMs, staleMs }) {
  if (!Number.isFinite(storedAt)) return 'expired';
  const age = now - storedAt;
  if (age <= freshMs) return 'fresh';
  if (age <= freshMs + staleMs) return 'stale';
  return 'expired';
}

// eslint-disable-next-line no-restricted-globals
const cacheOf = (env) => env.NEWS_CACHE || (typeof caches === 'undefined' ? null : caches.default);
const refreshing = new Set();

const save = async (resp) => ({
  status: resp.status, headers: [...resp.headers], text: await resp.text(),
});

function answer(saved, state) {
  const headers = new Headers(saved.headers);
  headers.delete('x-news-stored');
  headers.set('x-news-cache', state);
  return new Response(saved.text, { status: saved.status, headers });
}

/** compute() (a Response) cached as described above */
export async function cachedNews(url, env, compute, ctx = null) {
  const cache = cacheOf(env);
  if (!cache) return compute();
  const clock = env.NEWS_CLOCK || Date.now;
  const windows = newsWindows(url);
  const id = `${url.origin}/__news-cache?${newsCacheKey(url)}`;
  const store = async () => {
    const saved = await save(await compute());
    if (saved.status === 200) {
      const headers = new Headers(saved.headers);
      headers.set('x-news-stored', String(clock()));
      // the Cache API keeps it for the fresh and the stale window
      headers.set('cache-control', `public, max-age=${Math.ceil((windows.freshMs + windows.staleMs) / 1000) || 1}`);
      await cache.put(id, new Response(saved.text, { status: 200, headers })).catch(() => {});
    }
    return saved;
  };
  const hit = await cache.match(id).catch(() => null);
  if (hit) {
    const saved = await save(hit);
    const state = cacheAge(Number(new Headers(saved.headers).get('x-news-stored')), clock(), windows);
    if (state === 'fresh') return answer(saved, 'fresh');
    if (state === 'stale') {
      if (!refreshing.has(id)) {
        refreshing.add(id);
        const refresh = store().catch(() => {}).finally(() => refreshing.delete(id));
        if (ctx?.waitUntil) ctx.waitUntil(refresh);
      }
      return answer(saved, 'stale');
    }
  }
  return answer(await store(), 'miss');
}
