/**
 * A polite client for the showcase's public API (order 136), built on Node's own fetch:
 *
 * - one request at a time (calls made at once wait for each other);
 * - a User-Agent that names the example, `accept: application/json`;
 * - a timeout per attempt (10 s) and one retry after 1 s, for a timeout, a network error or a
 *   5xx; never for a 4xx (a 429 says when to try again);
 * - at most 10 requests a run, retries included;
 * - an ETag cache: an answer's ETag and body are kept, the next request for it sends
 *   If-None-Match, and a 304 answers from the cache (nothing is downloaded again).
 *
 * The cache is a plain object ({ [url]: { etag, body } }) the caller loads and saves (digest.mjs
 * keeps it in .digest-cache.json). Only paths of the base URL are asked for.
 *
 * @typedef {{ etag: string, body: unknown }} CacheEntry
 * @typedef {Record<string, CacheEntry>} Cache
 * @typedef {{ path: string, status: number, fromCache: boolean, attempts: number }} LogEntry
 * @typedef {{ path: string, status: number, fromCache: boolean, attempts: number, body: any }} Answer
 * @typedef {(url: string, init: { headers: Record<string, string>, signal: AbortSignal }) => Promise<Response>} FetchFn
 * @typedef {import('../../types/api.d.ts').components['schemas']['Error']} ApiError
 */

export const USER_AGENT = 'dbg-node-digest/1.0 (+https://github.com/moved-permanently/dbg-com/tree/main/examples/node-digest)';
export const MAX_REQUESTS = 10;

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * @param {{ base: string, cache?: Cache, fetchFn?: FetchFn, maxRequests?: number, timeoutMs?: number, retryDelayMs?: number }} options
 */
export function createClient({
  base, cache = {}, fetchFn = fetch, maxRequests = MAX_REQUESTS, timeoutMs = 10000, retryDelayMs = 1000,
}) {
  const origin = new URL(base).origin;
  /** @type {LogEntry[]} */
  const log = [];
  let requests = 0;
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();

  /**
   * one attempt: the response, or an Error with `retry` set for what may be tried once more
   * @param {string} url
   * @param {Record<string, string>} headers
   */
  async function attempt(url, headers) {
    if (requests >= maxRequests) throw new Error(`the request budget of ${maxRequests} used (at most ${maxRequests} requests a run)`);
    requests += 1;
    try {
      const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (res.status >= 500) throw Object.assign(new Error(`HTTP ${res.status}`), { retry: true });
      return res;
    } catch (e) {
      const err = /** @type {Error & { retry?: boolean }} */ (e);
      if (err.retry) throw err;
      const message = err.name === 'TimeoutError' || err.name === 'AbortError' ? `no answer in ${timeoutMs} ms` : err.message;
      throw Object.assign(new Error(message), { retry: true });
    }
  }

  /**
   * @param {string} path
   * @returns {Promise<Answer>}
   */
  async function run(path) {
    const url = new URL(path, `${origin}/`);
    if (url.origin !== origin || !String(path).startsWith('/') || String(path).startsWith('//')) {
      throw new Error(`only paths of ${origin} are asked for, not ${path}`);
    }
    const key = url.href;
    const shown = `${url.pathname}${url.search}`;
    const cached = cache[key];
    /** @type {Record<string, string>} */
    const headers = { 'user-agent': USER_AGENT, accept: 'application/json' };
    if (cached?.etag) headers['if-none-match'] = cached.etag;
    let res;
    let attempts = 0;
    for (;;) {
      attempts += 1;
      try {
        res = await attempt(key, headers); // eslint-disable-line no-await-in-loop
        break;
      } catch (e) {
        const err = /** @type {Error & { retry?: boolean }} */ (e);
        if (!err.retry || attempts >= 2) throw new Error(`GET ${shown}: ${err.message}${err.retry ? ' (tried twice)' : ''}`);
        await wait(retryDelayMs); // eslint-disable-line no-await-in-loop
      }
    }
    if (res.status === 304) {
      if (!cached || cached.body === undefined) throw new Error(`GET ${shown}: 304 without a cached answer`);
      log.push({
        path: shown, status: 304, fromCache: true, attempts,
      });
      return {
        path: shown, status: 304, fromCache: true, attempts, body: cached.body,
      };
    }
    if (res.status === 429) {
      throw new Error(`GET ${shown}: HTTP 429, rate limited: try again in ${res.headers.get('retry-after') || 60} s`);
    }
    if (!res.ok) throw new Error(`GET ${shown}: HTTP ${res.status}`);
    let body;
    try {
      body = JSON.parse(await res.text());
    } catch {
      throw new Error(`GET ${shown}: the answer is not JSON`);
    }
    const etag = res.headers.get('etag');
    if (etag) cache[key] = { etag, body };
    log.push({
      path: shown, status: res.status, fromCache: false, attempts,
    });
    return {
      path: shown, status: res.status, fromCache: false, attempts, body,
    };
  }

  return {
    /**
     * one GET, after the ones asked for before it
     * @param {string} path
     * @returns {Promise<Answer>}
     */
    get(path) {
      const next = queue.then(() => run(path));
      queue = next.catch(() => {});
      return next;
    },
    cache,
    log,
    /** how many requests were sent, retries included */
    requests: () => requests,
  };
}
