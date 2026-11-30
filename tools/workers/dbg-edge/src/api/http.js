/** JSON answers of the /api routes: CORS for previews, a meta object, errors as JSON. */
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'accept, content-type',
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
 * GET an upstream URL with Cloudflare's cache (ttl seconds) and a browser user agent, one retry
 * on failure; throws ApiError 502 'upstream' when the retry fails too.
 */
export async function upstream(url, ttl, { accept = '*/*', as = 'text', notFound = false } = {}, tries = 2) {
  let resp;
  try {
    resp = await fetch(url, {
      headers: {
        accept,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      // only good answers are cached: an error must not stick for the whole ttl
      cf: { cacheTtlByStatus: { '200-299': tries > 1 ? ttl : 0, '300-599': 0 }, cacheEverything: true },
    });
  } catch (e) {
    if (tries > 1) return upstream(url, ttl, { accept, as, notFound }, tries - 1);
    throw new ApiError(502, 'upstream', `upstream not reachable: ${new URL(url).host}`);
  }
  if (resp.status === 404 && notFound) throw new ApiError(404, 'not-found', `nothing at ${new URL(url).pathname}`);
  if (!resp.ok) {
    // one retry without cache: www.eurex.com answers an occasional 404 for a page that exists
    const retry = tries > 1 && (resp.status === 404 || resp.status >= 500);
    if (retry) return upstream(url, ttl, { accept, as, notFound }, tries - 1);
    const { host, pathname } = new URL(url);
    throw new ApiError(502, 'upstream', `upstream answered ${resp.status}: ${host}${pathname}`);
  }
  return as === 'json' ? resp.json() : resp.text();
}
