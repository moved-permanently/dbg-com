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

export function json(body, { status = 200, maxAge = 30 } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': status === 200 ? `public, max-age=${maxAge}` : 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      ...CORS,
    },
  });
}

export const errorBody = (code, message) => ({ error: code, message: message || code });

/**
 * GET an upstream URL with Cloudflare's cache (ttl seconds) and a browser user agent; throws
 * ApiError 502 'upstream' on a network error or a non-2xx answer.
 */
export async function upstream(url, ttl, { accept = '*/*', as = 'text' } = {}) {
  let resp;
  try {
    resp = await fetch(url, {
      headers: {
        accept,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      cf: { cacheTtl: ttl, cacheEverything: true },
    });
  } catch (e) {
    throw new ApiError(502, 'upstream', `upstream not reachable: ${new URL(url).host}`);
  }
  if (!resp.ok) {
    const { host, pathname } = new URL(url);
    throw new ApiError(502, 'upstream', `upstream answered ${resp.status}: ${host}${pathname}`);
  }
  return as === 'json' ? resp.json() : resp.text();
}
