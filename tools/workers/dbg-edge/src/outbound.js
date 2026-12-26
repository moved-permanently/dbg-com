/**
 * Every outbound fetch of the Worker goes through outbound() (order 118, docs/security-review.md):
 * one allowlist of the upstreams the showcase needs, checked on the URL as the runtime will send
 * it (after URL normalisation, so an encoded traversal cannot leave an allowed path), and on every
 * redirect, which outbound() follows itself (at most 3, GET and HEAD only, to allowed upstreams
 * only). A caller that asks for redirect: 'manual' (the page proxy) gets the redirect as it is.
 * A refused URL throws an ApiError 502 `upstream` naming the host, before anything is sent.
 * test/dbg-edge-security-review.test.mjs checks that no module calls fetch() directly.
 */
/* global globalThis */
import { ApiError } from './api/errors.js';

const SITES = '(dbg-com|dbg-eurex)';

/** the upstreams: host, and for the admin API the path (this org's two sites only) */
export const ALLOWED_UPSTREAMS = [
  // the public www pages the news lists, status probes and import plans read
  { host: 'www.deutsche-boerse.com' },
  { host: 'www.eurex.com' },
  { host: 'www.cashmarket.deutsche-boerse.com' },
  // the two brand origins (ORIGINS) and their preview tier (sheets, dark-site copies)
  { host: 'main--dbg-com--moved-permanently.aem.live' },
  { host: 'main--dbg-com--moved-permanently.aem.page' },
  { host: 'main--dbg-eurex--moved-permanently.aem.live' },
  { host: 'main--dbg-eurex--moved-permanently.aem.page' },
  // the admin API: status, preview, live, log … of dbg-com and dbg-eurex, nothing else
  { host: 'admin.hlx.page', path: new RegExp(`^/[a-z]+/moved-permanently/${SITES}(/|$)`) },
  // the DA documents of dbg-com (import/take-out.js, with the editor's own token)
  { host: 'admin.da.live', path: /^\/source\/moved-permanently\/dbg-com\// },
  // the sign-in (gate.js)
  { host: 'ims-na1.adobelogin.com', path: /^\/ims\// },
  // the brand hosts themselves (status probes of the published pages)
  { host: 'deutsche-boerse.goeslive.today' },
  { host: 'eurex.goeslive.today' },
];

/** whether a URL is one of the allowed upstreams (https only, no credentials, no port) */
export function allowedUpstream(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const entry = ALLOWED_UPSTREAMS.find((e) => e.host === url.hostname);
  return Boolean(entry && (!entry.path || entry.path.test(url.pathname)));
}

const refuse = (url) => {
  let host = 'an invalid URL';
  try {
    host = new URL(String(url)).hostname || host;
  } catch { /* invalid */ }
  return new ApiError(502, 'upstream', `not an allowed upstream: ${host}`);
};

const MAX_REDIRECTS = 3;

/** fetch(input, init) for allowed upstreams only (see the module comment) */
export async function outbound(input, init = {}) {
  const request = input instanceof Request ? input : null;
  let url = request ? request.url : String(input);
  if (!allowedUpstream(url)) throw refuse(url);
  const method = String(init.method || request?.method || 'GET').toUpperCase();
  const wanted = init.redirect || request?.redirect || 'follow';
  if (wanted === 'manual' || wanted === 'error' || !['GET', 'HEAD'].includes(method)) {
    const redirect = wanted === 'follow' ? 'manual' : wanted;
    return globalThis.fetch(input, { ...init, redirect });
  }
  const REDIRECTS = [301, 302, 303, 307, 308];
  let resp = await globalThis.fetch(input, { ...init, redirect: 'manual' });
  for (let hop = 0; hop < MAX_REDIRECTS && REDIRECTS.includes(resp.status); hop += 1) {
    const location = resp.headers.get('location');
    if (!location) return resp;
    url = new URL(location, url).href;
    if (!allowedUpstream(url)) throw refuse(url);
    // eslint-disable-next-line no-await-in-loop
    resp = await globalThis.fetch(url, { ...init, redirect: 'manual' });
  }
  return resp;
}
