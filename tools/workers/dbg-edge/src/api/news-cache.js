/**
 * Cache of /api/news (order 44): pages that list news (the Eurex circulars, /dbg-de/media) must
 * not wait for a slow upstream. Each answer is kept in the Cache API of the Cloudflare location:
 * - fresh for the time the answer says (5 min for the public lists, 15 s with the feed imports);
 * - after that, the public lists are served stale for at most 30 min more while one fresh answer
 *   is fetched in the background (ctx.waitUntil), so news is never more than 35 min old; answers
 *   with the feed imports are never served stale, so a new import shows within seconds;
 * - only 200 answers are kept. The answer keeps its own meta.asOf (when the data was read), so
 *   the source line under the list stays truthful about its age.
 * - one entry per source, language and tag, whatever the limit (order 91): it holds the longest
 *   list (NEWS_MAX items) and every answer is cut to its own limit, so a list asked with a limit
 *   no page uses (the GraphQL demo's 3) is served from the entry the pages made instead of
 *   waiting for the upstream.
 * - since order 114 a press list (dbg-press, eurex-circulars, eurex-news) asked for more than
 *   www's first page has an entry of its own (`pages=all`, the list read across its pages); asked
 *   for 10 or fewer it keeps the first-page entry, so widgets still cost one www request.
 * - since order 121 a refresh in the background reads the paged lists with a longer budget, and
 *   a partial refresh with fewer items does not replace a fuller entry of the same list (a
 *   location whose further-page reads ran out of time answered 10 of 285 for 30 minutes).
 * Headers: x-news-cache fresh | stale | miss. Unit tests: test/dbg-edge-news-cache.test.mjs,
 * test/dbg-edge-news-cache-limits.test.mjs.
 */
import {
  FIRST_PAGE, PRESS_SOURCES, maxLimit, readsPages,
} from './news.js';

const LISTS = { freshMs: 5 * 60000, staleMs: 30 * 60000 };
/** the most items /api/news answers (the IR lists: 300, see news.js maxLimit) */
export const NEWS_MAX = 50;
const PARTIAL_FRESH_MS = 60000;
const FEEDS = { freshMs: 15000, staleMs: 0 };

const sourceOf = (url) => url.searchParams.get('source') || 'all';
/** the limit asked for: 1 to the source's maximum (50; 300 for the paged lists), default 10 */
const limitOf = (url) => Math.min(Math.max(Number(url.searchParams.get('limit')) || 10, 1), maxLimit(sourceOf(url)));

/**
 * the normalized query: source and language with their defaults, the tag if set, and
 * pages=all for a press list asked beyond its first page
 */
export function newsCacheKey(url) {
  const p = url.searchParams;
  const key = new URLSearchParams({
    source: p.get('source') || 'all',
    lang: p.get('lang') === 'de' ? 'de' : 'en',
  });
  // the optional tag filter (eurex-news tag=Focus): in the key only when set, so the keys of
  // the lists without a tag stay as they were
  const tag = (p.get('tag') || '').trim().toLowerCase();
  if (tag) key.set('tag', tag);
  // a press list beyond its first page (order 114); the IR lists always page and keep their key
  const source = key.get('source');
  if (PRESS_SOURCES.includes(source) && readsPages(source, limitOf(url))) key.set('pages', 'all');
  return key.toString();
}

/**
 * the address the entry is computed for: the same list with the most items of its source; a
 * press list asked for its first page only: that page's 10 (order 114)
 */
export function fullNewsUrl(url) {
  const full = new URL(url);
  const source = sourceOf(url);
  const firstOnly = maxLimit(source) > 50 && !readsPages(source, limitOf(url));
  full.searchParams.set('limit', String(firstOnly ? FIRST_PAGE : maxLimit(source)));
  return full;
}

/** a stored answer (JSON text) cut to the limit of `url`; text without an items list unchanged */
export function cutNews(text, url) {
  let body;
  try {
    body = JSON.parse(text);
  } catch (e) {
    return text;
  }
  if (!body || !Array.isArray(body.items)) return text;
  const limit = limitOf(url);
  // cut to a smaller limit: there is more beyond this answer (order 108)
  const cut = body.items.length > limit;
  const more = 'more' in body || cut ? { more: Boolean(body.more) || cut } : {};
  return JSON.stringify({ ...body, items: body.items.slice(0, limit), ...more });
}

const itemsOf = (text) => {
  try {
    const body = JSON.parse(text);
    if (!Array.isArray(body?.items)) return null;
    return { n: body.items.length, partial: body.meta?.partial === true };
  } catch (e) {
    return null;
  }
};

/**
 * which answer an entry keeps after a refresh (order 121): 'next', unless the next one is partial
 * and the previous one of the same list has more items ('previous'); a complete answer always
 * replaces, since an entry may have gone from www
 */
export function betterEntry(previousText, nextText) {
  const next = itemsOf(nextText);
  const previous = previousText ? itemsOf(previousText) : null;
  if (!next || !previous || !next.partial) return 'next';
  return previous.n > next.n ? 'previous' : 'next';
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
// after a refresh that kept the fuller entry: no new one for a minute (www is slow right now)
const RETRY_MS = 60000;
const pausedUntil = new Map();

const save = async (resp) => ({
  status: resp.status, headers: [...resp.headers], text: await resp.text(),
});

function answer(saved, state, url) {
  const headers = new Headers(saved.headers);
  headers.delete('x-news-stored');
  headers.delete('x-news-fresh-ms');
  const own = headers.get('x-news-cache-control');
  headers.delete('x-news-cache-control');
  if (own) headers.set('cache-control', own);
  headers.delete('content-length');
  headers.set('x-news-cache', state);
  const text = saved.status === 200 ? cutNews(saved.text, url) : saved.text;
  return new Response(text, { status: saved.status, headers });
}

/**
 * compute() (a Response for the list with NEWS_MAX items, fullNewsUrl) cached as described above;
 * the answer is cut to the limit of `url`
 */
export async function cachedNews(url, env, compute, ctx = null) {
  const cache = cacheOf(env);
  if (!cache) return answer(await save(await compute()), 'miss', url);
  const clock = env.NEWS_CLOCK || Date.now;
  const windows = newsWindows(url);
  const id = `${url.origin}/__news-cache?${newsCacheKey(url)}`;
  const store = async ({ background = false, previous = null } = {}) => {
    const saved = await save(await compute({ background }));
    if (saved.status === 200 && betterEntry(previous, saved.text) === 'previous') {
      pausedUntil.set(id, clock() + RETRY_MS);
      return saved;
    }
    if (saved.status === 200) {
      const headers = new Headers(saved.headers);
      headers.set('x-news-stored', String(clock()));
      // a partial IR list (order 105) is fresh for a minute only, so the next refresh completes it
      if (/"partial":true/.test(saved.text)) headers.set('x-news-fresh-ms', String(PARTIAL_FRESH_MS));
      // the Cache API keeps it for the fresh and the stale window
      // the Cache API keeps the entry for both windows; the answer keeps the route's own
      // Cache-Control (order 122: before, an answer from the cache told browsers max-age=2100)
      headers.set('x-news-cache-control', headers.get('cache-control') || '');
      headers.set('cache-control', `public, max-age=${Math.ceil((windows.freshMs + windows.staleMs) / 1000) || 1}`);
      await cache.put(id, new Response(saved.text, { status: 200, headers })).catch(() => {});
    }
    return saved;
  };
  const hit = await cache.match(id).catch(() => null);
  if (hit) {
    const saved = await save(hit);
    const stored = new Headers(saved.headers);
    const freshMs = Number(stored.get('x-news-fresh-ms')) || windows.freshMs;
    const state = cacheAge(Number(stored.get('x-news-stored')), clock(), { ...windows, freshMs });
    if (state === 'fresh') return answer(saved, 'fresh', url);
    if (state === 'stale') {
      if (!refreshing.has(id) && !((pausedUntil.get(id) || 0) > clock())) {
        refreshing.add(id);
        const refresh = store({ background: true, previous: saved.text })
          .catch(() => {}).finally(() => refreshing.delete(id));
        if (ctx?.waitUntil) ctx.waitUntil(refresh);
      }
      return answer(saved, 'stale', url);
    }
  }
  const saved = await store();
  // order 158: a list read only in part while the visitor waited (6 s) is completed in the
  // background at once (20 s budget), so the next visitor gets it whole
  if (saved.status === 200 && /"partial":true/.test(saved.text) && !refreshing.has(id)) {
    refreshing.add(id);
    const refresh = store({ background: true, previous: saved.text })
      .catch(() => {}).finally(() => refreshing.delete(id));
    if (ctx?.waitUntil) ctx.waitUntil(refresh);
  }
  return answer(saved, 'miss', url);
}
