/**
 * Cache of the instrument search (order 33): several people typing at once, a request per pause
 * of the search field, must not each reach D1 (a burst of heavy queries makes D1 answer
 * 'overloaded' to everyone).
 *
 * - Key: the normalized search (searchKey): the FTS terms of the words, the filters in a fixed
 *   order, sort, limit, offset, scope; plus the data version. ISIN and WKN searches are not cached:
 *   they are one indexed lookup, and the import checks each new ISIN through them.
 * - Lifetime: 60 s (the Cache API of the Cloudflare location, `cache-control: max-age=60`), so a
 *   cached answer is at most a minute old. Only 200 answers are kept.
 * - Identical searches arriving while one is running share its answer (per Worker instance). The
 *   running one is kept alive when its visitor leaves; if it is lost all the same (a promise
 *   settles only while the request that created it runs), the waiting search runs itself.
 * - Imports: searchChanged() gives the data a new version (in memory and in the Cache API of the
 *   location of the import), so word searches there skip what was cached before the import. The
 *   six-hourly plan does the same; in other locations a cached answer can be up to 60 s old.
 * Headers: x-search-cache hit | shared | miss | bypass, and Server-Timing cache;desc=….
 * Unit tests: test/dbg-edge-search-cache.test.mjs, test/dbg-edge-api-instruments.test.mjs.
 */
import { ftsQuery, isCode, FILTERS } from './instruments.js';
import { brands } from '../origins.js';

export const MAX_AGE = 60;
const MAX_VALUES = 10;

/** The normalized search of a URL as a string, or null when it is not cached (ISIN, WKN). */
export function searchKey(url) {
  const params = url.searchParams;
  const q = (params.get('q') || '').trim();
  if (q && isCode(q)) return null;
  const key = new URLSearchParams();
  key.set('q', q ? ftsQuery(q) || '' : '');
  FILTERS.forEach((facet) => {
    [...new Set(params.getAll(facet).filter(Boolean).slice(0, MAX_VALUES))].sort()
      .forEach((v) => key.append(facet, v));
  });
  ['maturityFrom', 'maturityTo', 'scope'].forEach((name) => {
    if (params.get(name)) key.set(name, params.get(name));
  });
  key.set('sort', params.get('sort') || 'relevance');
  key.set('limit', params.get('limit') || '20');
  key.set('offset', params.get('offset') || '0');
  return key.toString();
}

let localVersion = 0;
let lastVersion = 0; // the version the last search of this instance found
const inflight = new Map();
// eslint-disable-next-line no-restricted-globals
const cacheOf = (env) => env.SEARCH_CACHE || (typeof caches === 'undefined' ? null : caches.default);
const versionUrl = (origin) => `${origin}/__search-cache/version`;

async function version(cache, origin) {
  const stored = await cache.match(versionUrl(origin)).catch(() => null);
  const value = stored ? Number(await stored.text()) || 0 : 0;
  return Math.max(localVersion, value);
}

/** The instrument data changed (an import, the plan run): answers cached before are skipped. */
export async function searchChanged(env) {
  localVersion = Math.max(Date.now(), localVersion + 1);
  const cache = cacheOf(env);
  if (!cache) return;
  const hosts = brands(env).map((b) => `https://${b.host}`);
  await Promise.all((hosts.length ? hosts : ['https://search.invalid']).map((origin) => cache.put(
    versionUrl(origin),
    new Response(String(localVersion), { headers: { 'cache-control': 'max-age=86400' } }),
  ).catch(() => {})));
}

const timingWith = (headers, desc, started) => {
  const parts = headers.get('server-timing');
  const own = `cache;desc="${desc}"`;
  if (desc === 'hit' || desc === 'shared') return `${own}, total;dur=${Date.now() - started}`;
  return parts ? `${own}, ${parts}` : own;
};

function answer(saved, desc, started) {
  const headers = new Headers(saved.headers);
  headers.set('x-search-cache', desc);
  headers.set('server-timing', timingWith(headers, desc, started));
  let { text } = saved;
  if (desc === 'hit' || desc === 'shared') {
    try {
      const body = JSON.parse(text);
      body.meta = { ...body.meta, tookMs: Date.now() - started };
      text = JSON.stringify(body);
    } catch { /* not JSON: as it is */ }
  }
  return new Response(text, { status: saved.status, headers });
}

const save = async (resp) => ({
  status: resp.status, headers: [...resp.headers], text: await resp.text(),
});

/**
 * The search answer for url: from the cache, shared with an identical running search, or
 * compute() (the D1 search, a Response) kept for MAX_AGE seconds when it is a 200 (stored in
 * ctx.waitUntil, after the answer).
 */
export async function cachedSearch(url, env, compute, started = Date.now(), ctx = null) {
  const key = searchKey(url);
  const cache = cacheOf(env);
  if (key === null || !cache) {
    const saved = await save(await compute());
    return answer(saved, 'bypass', started);
  }
  // registered before the first await, so searches arriving in the same moment find it
  const flight = `${url.origin}?${key}`;
  if (inflight.has(flight)) {
    const shared = inflight.get(flight);
    const result = await shared.catch(() => null);
    if (result?.error) throw result.error;
    if (result) return answer(result.saved, 'shared', started);
    if (inflight.get(flight) === shared) inflight.delete(flight);
    return cachedSearch(url, env, compute, started, ctx);
  }
  const running = (async () => {
    // the version and the answer under the last version seen are read together; only when the
    // version has changed (an import) is the answer read again under the new one
    const idOf = (v) => `${url.origin}/__search-cache/v${v}?${key}`;
    const guess = lastVersion;
    const [current, early] = await Promise.all([
      version(cache, url.origin),
      cache.match(idOf(guess)).catch(() => null),
    ]);
    lastVersion = current;
    const id = idOf(current);
    const hit = current === guess ? early : await cache.match(id).catch(() => null);
    if (hit) return { saved: await save(hit), source: 'hit' };
    let saved;
    try {
      saved = await save(await compute());
    } catch (error) {
      return { error }; // the search itself failed: for everyone who shares it
    }
    if (saved.status === 200) {
      const kept = new Response(saved.text, { status: 200, headers: saved.headers });
      // stored after the answer has gone out (identical searches meanwhile share this one)
      // until it is stored, identical searches keep sharing the running one
      const storing = cache.put(id, kept).catch(() => {}).finally(() => inflight.delete(flight));
      if (ctx?.waitUntil) ctx.waitUntil(storing);
      else await storing;
      return { saved, source: 'miss', storing };
    }
    return { saved, source: 'miss' };
  })();
  inflight.set(flight, running);
  ctx?.waitUntil?.(running.catch(() => {}));
  let storing = null;
  try {
    const result = await running;
    storing = result.storing || null;
    if (result.error) throw result.error;
    return answer(result.saved, result.source, started);
  } finally {
    if (!storing) inflight.delete(flight);
  }
}
