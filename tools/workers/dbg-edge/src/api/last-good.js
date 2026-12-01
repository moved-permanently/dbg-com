/**
 * The last good answer of the data APIs (order 65, demo day from a meeting-room network): when an
 * upstream (www.eurex.com, www.deutsche-boerse.com) fails or hangs, the market, Eurex and news
 * APIs and the RSS feeds answer with the last good answer of the same request, for at most 24 h,
 * instead of an error. It is kept in the Cache API of the Cloudflare location, saved at most once
 * a minute per request. A served copy is marked: header x-last-good: stale, browser cache 15 s so
 * the page asks again soon, and in JSON meta.stale true; its own meta.asOf stays, so the source
 * line shows the age ("letzter bekannter Stand …"). A healthy answer is not changed. Without a
 * stored answer the error goes out as before and the block shows its note.
 * Unit tests: test/dbg-edge-last-good.test.mjs.
 */

const KEEP_MS = 24 * 3600000;
const SAVE_EVERY_MS = 60000;

/** the routes that keep a last good answer */
export const keepsLastGood = (pathname) => /^\/api\/(market|eurex)\//.test(pathname)
  || pathname === '/api/news' || pathname === '/api/news.rss';

/** the cache key of a request: its path and its query sorted */
export function lastGoodKey(url) {
  const query = new URLSearchParams([...url.searchParams].sort(([a], [b]) => a.localeCompare(b)));
  const q = query.toString();
  return `${url.origin}/__last-good${url.pathname}${q ? `?${q}` : ''}`;
}

/** a stored JSON answer marked stale, its own meta kept; null when it is no JSON object */
export function staleJson(text) {
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return JSON.stringify({ ...body, meta: { ...(body.meta || {}), stale: true } });
  } catch (e) {
    return null;
  }
}

// eslint-disable-next-line no-restricted-globals
const cacheOf = (env) => env.LAST_GOOD || (typeof caches === 'undefined' ? null : caches.default);
const saved = new WeakMap(); // per cache: key -> when it was last saved (this isolate)

/** compute() (a Response), with the last good answer when it fails with 5xx */
export async function withLastGood(url, env, compute, ctx = null) {
  const cache = cacheOf(env);
  if (!cache) return compute();
  const clock = env.LAST_GOOD_CLOCK || Date.now;
  const key = lastGoodKey(url);
  const resp = await compute();
  if (resp.status === 200) {
    if (!saved.has(cache)) saved.set(cache, new Map());
    const times = saved.get(cache);
    if (!(clock() - (times.get(key) ?? -Infinity) < SAVE_EVERY_MS)) {
      times.set(key, clock());
      const copy = resp.clone();
      const put = copy.text().then((text) => {
        const headers = new Headers(copy.headers);
        headers.set('x-last-good-stored', String(clock()));
        headers.set('cache-control', `public, max-age=${KEEP_MS / 1000}`);
        return cache.put(key, new Response(text, { status: 200, headers }));
      }).catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(put);
      else await put;
    }
    return resp;
  }
  if (resp.status < 500) return resp;
  const hit = await cache.match(key).catch(() => null);
  if (!hit) return resp;
  const stored = Number(hit.headers.get('x-last-good-stored'));
  if (!Number.isFinite(stored) || clock() - stored > KEEP_MS) return resp;
  const text = await hit.text();
  const body = /json/.test(hit.headers.get('content-type') || '') ? staleJson(text) : text;
  if (body === null) return resp;
  const headers = new Headers(hit.headers);
  headers.delete('x-last-good-stored');
  headers.delete('x-news-cache');
  headers.set('x-last-good', 'stale');
  headers.set('cache-control', 'public, max-age=15');
  return new Response(body, { status: 200, headers });
}
