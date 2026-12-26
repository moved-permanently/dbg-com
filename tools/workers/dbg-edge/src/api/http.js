import { outbound } from '../outbound.js';
import { ApiError } from './errors.js';
/** JSON answers of the /api routes: CORS for previews, a meta object, errors as JSON. */
export { ApiError } from './errors.js';
export { isOwnKey } from './own-key.js';

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'accept, content-type, if-none-match',
  // ETag (order 122) and the rate limit's cost, readable on other origins (aem.page previews)
  'access-control-expose-headers': 'etag, x-rate-limit, x-news-cache, retry-after, x-changes-age, x-showcase-version',
  'access-control-max-age': '86400',
};

export function json(body, { status = 200, maxAge = 30, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': status === 200 ? `public, max-age=${maxAge}` : 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      ...CORS,
      ...headers,
    },
  });
}

export const errorBody = (code, message) => ({ error: code, message: message || code });

/**
 * How long one upstream attempt may take (order 65): a www host that hangs instead of failing
 * must not hold the page's block in its loading state. Two attempts (8 s) stay inside the
 * browser's 12 s (fetchApi), so a hang still ends with the last good answer, not the note.
 * UPSTREAM_TIMEOUT_MS in the Worker's env.
 */
export const UPSTREAM = { timeoutMs: 4000 };

/**
 * GET an upstream URL with Cloudflare's cache (ttl seconds) and a browser user agent, one retry
 * on failure or when an attempt takes longer than timeoutMs; throws ApiError 502 'upstream'
 * when the retry fails too. valid(body): whether a 200 has the content it should have; one that
 * has not counts as failed, and its retry skips the cache, which may hold that same answer.
 */
export async function upstream(url, ttl, {
  accept = '*/*', as = 'text', notFound = false, timeoutMs = UPSTREAM.timeoutMs,
  valid = () => true, fresh = false,
} = {}, tries = 2) {
  const again = (more = {}) => upstream(url, ttl, {
    accept, as, notFound, timeoutMs, valid, ...more,
  }, tries - 1);
  const { host, pathname } = new URL(url);
  const gone = (e) => new ApiError(502, 'upstream', e?.name === 'TimeoutError'
    ? `upstream did not answer within ${timeoutMs} ms: ${host}`
    : `upstream not reachable: ${host}`);
  let resp;
  try {
    resp = await outbound(url, {
      headers: {
        accept,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      // only good answers are cached: an error must not stick for the whole ttl
      ...(fresh ? { cache: 'no-store' } : {
        cf: { cacheTtlByStatus: { '200-299': tries > 1 ? ttl : 0, '300-599': 0 }, cacheEverything: true },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (tries > 1) return again();
    throw gone(e);
  }
  if (resp.status === 404 && notFound) throw new ApiError(404, 'not-found', `nothing at ${pathname}`);
  if (!resp.ok) {
    // one retry without cache: www.eurex.com answers an occasional 404 for a page that exists
    const retry = tries > 1 && (resp.status === 404 || resp.status >= 500);
    if (retry) return again();
    throw new ApiError(502, 'upstream', `upstream answered ${resp.status}: ${host}${pathname}`);
  }
  let body;
  try {
    body = await (as === 'json' ? resp.json() : resp.text());
  } catch (e) {
    // the body stopped arriving (the timeout covers it too)
    if (tries > 1) return again();
    throw gone(e);
  }
  if (valid(body)) return body;
  if (tries > 1) return again({ fresh: true });
  throw new ApiError(502, 'upstream', `upstream answered without the expected content: ${host}${pathname}`);
}
