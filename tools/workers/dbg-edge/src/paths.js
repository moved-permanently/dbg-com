/**
 * Page paths from clients and sheets (order 118, docs/security-review.md): normalised once, the
 * same way everywhere, before they become part of an upstream or in-process URL. The URL parser
 * treats an encoded dot (%2e) as a dot, so "/%2e%2e/" would climb out of the route it was put
 * into (it did: GraphQL page(path: "/%2e%2e/%2e%2e/api/status") ran /api/status in-process).
 * Pure; tests: test/dbg-edge-security-review.test.mjs.
 */

export const MAX_PATH = 512;

/** a segment: letters and digits of any script, and - _ . ~ (no dot segments, no controls) */
const SEGMENT = /^[\p{L}\p{N}\p{M}_~.-]+$/u;

/**
 * the page path for a client or sheet value ("dbg-de/x/", "/dbg-de%2Fx"): one leading slash, no
 * trailing slash, encoded slashes as slashes, decoded once; null for anything else: dot segments
 * (also encoded or double-encoded), empty segments, backslashes, query or fragment, other hosts,
 * controls and invisible or bidirectional characters, invalid escapes, more than 512 characters
 */
export function safePagePath(value) {
  if (typeof value !== 'string' || !value || value.length > MAX_PATH) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (decoded.length > MAX_PATH || /[%\\?#\s]/u.test(decoded)) return null;
  const segments = decoded.replace(/^\/+/, '').replace(/\/+$/, '').split('/');
  if (decoded.startsWith('//')) return null;
  if (segments.length === 1 && segments[0] === '') return '/';
  if (segments.some((s) => !s || s === '.' || s === '..' || !SEGMENT.test(s))) return null;
  return `/${segments.join('/')}`;
}

/**
 * whether an in-process path stays what it is when the URL parser reads it (no dot segments
 * after decoding): the GraphQL resolvers' route calls refuse anything else
 */
export function stableInternalPath(path) {
  try {
    const url = new URL(path, 'https://internal.invalid');
    return url.origin === 'https://internal.invalid' && `${url.pathname}${url.search}` === path;
  } catch {
    return false;
  }
}

/**
 * a page path as /api/content and GraphQL page(path:) take it (order 135): safePagePath, keeping
 * one trailing slash, which names the folder's index page (a DA document named index, served at
 * /x/ next to a page /x); null for what safePagePath refuses and for more than one trailing slash
 */
export function contentPagePath(value) {
  const base = safePagePath(value);
  if (!base || base === '/') return base;
  const decoded = decodeURIComponent(value);
  if (/\/\/$/.test(decoded)) return null;
  return decoded.endsWith('/') ? `${base}/` : base;
}
