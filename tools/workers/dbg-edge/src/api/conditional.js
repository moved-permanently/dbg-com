/**
 * Conditional requests (order 122): every 200 JSON, Atom or RSS answer of a GET or HEAD gets a
 * weak ETag, and a request whose If-None-Match names it gets 304 without a body (ETag,
 * Cache-Control and CORS kept). Weak, because the hash leaves out when the data was read
 * (`meta.asOf`, `meta.tookMs`, the changes feed's `since`, an RSS `<lastBuildDate>`, an Atom
 * feed's own `<updated>`, which is
 * the newest entry's time or, without entries, the time of reading): the same data read later
 * is the same representation for a client's cache. Applied last, on the answer as it goes out,
 * so it works the same for computed answers and those from the news cache, the search cache and the
 * last good answer (each cut to its own limit, so each has its own ETag). Tests:
 * test/dbg-edge-etag.test.mjs.
 */

// since order 124 also the text answers (/api/docs, /api/types/, /api/graphql/schema); since
// order 132 the JSON media types with a +json suffix (the SBOMs: application/vnd.cyclonedx+json)
const TYPES = /^(application\/(json|[\w.-]+\+json|atom\+xml|rss\+xml)|text\/(html|markdown|plain))\b/i;
/** what a browser on another origin may read of an answer */
export const EXPOSED = 'etag, x-rate-limit, x-news-cache, retry-after, x-changes-age, x-showcase-version';

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** the text the ETag is computed from: the body without the time it was read */
function canonical(text, type) {
  if (/json/i.test(type)) {
    try {
      const body = JSON.parse(text);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return text;
      // the default window of /api/changes (24 hours ago) moves every second; its items count
      const { since, ...rest } = body;
      // /api/search names when it read the index (order 128); the ranking does not change with it
      if (rest.index && typeof rest.index === 'object') {
        const { asOf, ...index } = rest.index;
        rest.index = index;
      }
      if (rest.meta && typeof rest.meta === 'object') {
        // /api/changes says how old its copy is (order 142): older is the same representation
        const {
          asOf, tookMs, ageSeconds, ...meta
        } = rest.meta;
        return JSON.stringify({ ...rest, meta });
      }
      return JSON.stringify(rest);
    } catch {
      return text;
    }
  }
  const xml = String(text).replace(/<lastBuildDate>[^<]*<\/lastBuildDate>/g, '');
  // an Atom feed's own <updated> (before its first entry); the entries keep theirs
  const at = xml.indexOf('<entry>');
  const head = at < 0 ? xml : xml.slice(0, at);
  return head.replace(/<updated>[^<]*<\/updated>/g, '') + (at < 0 ? '' : xml.slice(at));
}

/** W/"<22 characters of the SHA-256 in base64url>" */
export async function etagFor(text, type = 'application/json') {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(text, type)));
  return `W/"${b64url(new Uint8Array(digest)).slice(0, 22)}"`;
}

const opaque = (tag) => String(tag).trim().replace(/^W\//, '');

/** whether an If-None-Match header names the ETag (weak comparison, lists, *) */
export function matchesEtag(header, etag) {
  if (!header || !etag) return false;
  if (header.trim() === '*') return true;
  return header.split(',').some((t) => opaque(t) === opaque(etag));
}

/** the answer with its ETag, or a 304 when the request already has it */
export async function conditional(request, response) {
  const headers = new Headers(response.headers);
  if (headers.get('access-control-allow-origin')) headers.set('access-control-expose-headers', EXPOSED);
  const type = headers.get('content-type') || '';
  const method = request.method.toUpperCase();
  const eligible = ['GET', 'HEAD'].includes(method) && response.status === 200 && TYPES.test(type);
  if (!eligible || !response.body) {
    const { status, statusText } = response;
    return new Response(response.body, { status, statusText, headers });
  }
  const text = await response.text();
  const etag = await etagFor(text, type);
  headers.set('etag', etag);
  if (matchesEtag(request.headers.get('if-none-match'), etag)) {
    ['content-length', 'content-type'].forEach((h) => headers.delete(h));
    return new Response(null, { status: 304, headers });
  }
  return new Response(method === 'HEAD' ? null : text, { status: 200, headers });
}
