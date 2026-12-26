/**
 * dbg-edge: front door of the Deutsche Börse Group showcase hosts on goeslive.today.
 * Each brand host goes to its Edge Delivery origin (ORIGINS: "host=origin,host=origin"), as
 * Adobe's reference Worker (adobe/aem-cloudflare-prod-worker) does: query cleanup, forwarded host,
 * no push invalidation. Pages, code and sheets get a one-minute browser cache, so a publish shows
 * within a minute; media keep their immutable headers. Every answer says noindex.
 * /migration-status* and /_dbg-auth/* go through the IMS sign-in gate (gate.js); the status pages
 * live on the group site only, so other brand hosts send them there. /api/* are the
 * showcase's data APIs (api/, docs/api/README.md); /api/import/* and /_overlay/* turn feed items
 * into published pages (import/). A cron trigger publishes the pages of the DA sheet /schedule when
 * they are due (schedule.js) and copies new page versions into the archive, /_archive/* shows them
 * (archive.js). Import plans listed in the DA sheet /import-plans run on the same cron (plans.js).
 * The dark site (darksite.js) replaces a brand's pages when it is switched on (DA sheet /darksite,
 * webhook /api/darksite/switch) and when aem.live fails for a page; the cron keeps its copies.
 */
import { errorLog } from './error-log.js';
import { versionOf, versionHeader } from './version.js';
import { gate, redirect, GATED_PREFIX } from './gate.js';
import { limitRequest, routeGroup, tagged } from './ratelimit.js';
import { runStatusProbes, shouldProbe } from './status.js';
import { syncPageText } from './page-text.js';
import api from './api/index.js';
import { conditional } from './api/conditional.js';
import { overlay, importApi } from './import/index.js';
import { TAKE_OUT, takeOutTask } from './import/take-out.js';
import { originFor, brands } from './origins.js';
import { runSchedule } from './schedule.js';
import { captureArchive, archivePage } from './archive.js';
import { runPlans } from './plans.js';
import { warmInstruments } from './api/instruments.js';
import { secured, httpsRedirect } from './security.js';
import {
  darkFor, darkOnFailure, darksiteApi, darksiteTarget, refreshDarksites,
} from './darksite.js';
import { outbound } from './outbound.js';
import { alternatesFor, withAlternates } from './alternates.js';
import { refreshChangesCopy } from './changes-copy.js';
import { FILES_PREFIX, servedFile } from './import/suspension-store.js';
import { circularFilePrefix } from './import/circulars.js';

export { originFor };

const MEDIA = /\/media_[0-9a-f]{40,}[/a-zA-Z0-9_-]*\.[0-9a-z]+$/;
const PAGE_CACHE = 'max-age=60, must-revalidate';

const extension = (path) => {
  const name = path.split('/').pop();
  const pos = name.lastIndexOf('.');
  return name === '' || pos < 1 ? '' : name.slice(pos + 1);
};

function originUrl(url, origin) {
  const target = new URL(url);
  let keep = [];
  if (MEDIA.test(url.pathname)) keep = ['format', 'height', 'optimize', 'width'];
  else if (extension(url.pathname) === 'json') keep = ['limit', 'offset', 'sheet'];
  [...target.searchParams.keys()].forEach((key) => {
    if (!keep.includes(key)) target.searchParams.delete(key);
  });
  target.searchParams.sort();
  target.hostname = origin;
  target.port = '';
  return target;
}

async function proxy(request, origin, env = {}) {
  const url = new URL(request.url);
  const req = new Request(originUrl(url, origin), request);
  req.headers.set('x-forwarded-host', url.hostname);
  req.headers.set('x-byo-cdn-type', 'cloudflare');
  // a page whose origin fails, answers 5xx or does not answer in time gets the dark-site copy
  // (darksite.js); without a copy (or for code and media) the answer stays as it is
  const page = Boolean(env.DARKSITE_SHEET) && darksiteTarget(url.pathname, request.method);
  let upstream;
  try {
    upstream = await outbound(req, {
      method: req.method,
      redirect: 'manual',
      ...(page ? { signal: AbortSignal.timeout(Number(env.ORIGIN_TIMEOUT_MS) || 8000) } : {}),
    });
  } catch (e) {
    const dark = page ? await darkOnFailure(request, env) : null;
    if (dark) return dark;
    if (!env.DARKSITE_SHEET) throw e;
    return new Response('The origin is not reachable.', {
      status: 502, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' },
    });
  }
  if (page && upstream.status >= 500) {
    const dark = await darkOnFailure(request, env);
    if (dark) return dark;
  }
  const resp = new Response(upstream.body, upstream);
  if (resp.status === 301 && url.search) {
    const location = resp.headers.get('location');
    if (location && !location.includes('?')) resp.headers.set('location', `${location}${url.search}`);
  }
  if (resp.status === 304) resp.headers.delete('content-security-policy');
  if (!MEDIA.test(url.pathname)) resp.headers.set('cache-control', PAGE_CACHE);
  resp.headers.delete('age');
  resp.headers.set('x-robots-tag', 'noindex, nofollow');
  return resp;
}

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const origin = originFor(url.hostname, env);
  if (!origin || url.pathname.startsWith('/drafts/')) {
    return new Response('Not Found', { status: 404, headers: { 'x-robots-tag': 'noindex, nofollow' } });
  }
  // abuse protection for the public APIs (ratelimit.js); GraphQL counts its cost in its route
  const apiGroup = routeGroup(url, request.method);
  let rate = null;
  if (apiGroup && apiGroup !== 'graphql') {
    rate = await limitRequest(request, env, apiGroup);
    if (rate.response) return rate.response;
  }
  if (url.pathname.startsWith('/_overlay/')) return overlay(request, env);
  if (url.pathname.startsWith('/_archive/')) return archivePage(request, env);
  if (url.pathname.startsWith('/api/import/')) return tagged(await importApi(request, env), rate);
  // conditional requests (order 122): ETag and 304 for the JSON, Atom and RSS answers
  if (url.pathname === '/api/darksite' || url.pathname.startsWith('/api/darksite/')) {
    return tagged(await conditional(request, await darksiteApi(request, env)), rate);
  }
  if (url.pathname.startsWith('/api/')) return tagged(await conditional(request, await api(request, env, ctx)), rate);
  const group = brands(env).find((b) => b.brand === 'dbg');
  // order 162: files an import plan keeps as they are (the daily notice PDF), on the group host
  if (url.pathname.startsWith(FILES_PREFIX) && ['GET', 'HEAD'].includes(request.method)
    && (!group || group.host === url.hostname.toLowerCase())) {
    const file = await servedFile(url.pathname, env);
    if (file) return file;
  }
  // order 203b: the circulars' attachment PDFs the circulars plan keeps, on the Eurex host
  const eurex = brands(env).find((b) => b.brand === 'eurex');
  if (['GET', 'HEAD'].includes(request.method) && (!eurex || eurex.host === url.hostname.toLowerCase())
    && [circularFilePrefix('en'), circularFilePrefix('de')].some((pre) => url.pathname.startsWith(pre))) {
    const file = await servedFile(url.pathname, env);
    if (file) return file;
  }
  if (url.pathname.startsWith(GATED_PREFIX) && group && group.host !== url.hostname.toLowerCase()) {
    return redirect(`https://${group.host}${url.pathname}${url.search}`);
  }
  // a brand switched to its dark site answers it for every page (not the status pages, APIs, code)
  const dark = await darkFor(request, env);
  if (dark) return dark;
  // the hreflang alternates of a group page and of the sitemap (order 134): the language map is
  // read while the origin answers, and waited for at most its budget (alternates.js)
  const rows = alternatesFor(request, env, ctx);
  const resp = await gate(request, env, (req) => proxy(req, origin, env), {
    [TAKE_OUT]: takeOutTask,
  });
  return withAlternates(request, resp, env, ctx, rows);
}

const logged = (name, promise) => promise.catch((e) => {
  // eslint-disable-next-line no-console
  console.error(name, e);
});

/** Cron (every minute): publishing, archive, plans, search warm-up, page text (order 154). */
function scheduled(event, env, ctx) {
  const now = new Date(event.scheduledTime);
  const chain = logged('schedule', runSchedule(env, now))
    .then(() => logged('archive', captureArchive(env, now)))
    .then(() => logged('warm', warmInstruments(env, now)))
    .then(() => logged('darksite', refreshDarksites(env, now)))
    // the publish event feed's ready copy (order 142, changes-copy.js)
    .then(() => logged('changes', refreshChangesCopy(env, now.getTime())))
    // every 5 minutes: the status probes (status.js, GET /api/status)
    .then(() => (shouldProbe(now) ? logged('status', runStatusProbes(env, now)) : null));
  // order 154: the pages' text for the site search, beside the chain (it waits 0.5 s per page)
  const pageText = logged('pagetext', syncPageText(env, now.getTime()));
  // order 161: the import plans beside the chain too (up to 40 s a minute for 25 plans)
  const plans = logged('plans', runPlans(env, now));
  ctx.waitUntil(Promise.all([chain, pageText, plans]));
}

/**
 * An exception nothing else caught (order 118): logged with the path, and since order 164 the
 * exception's name, message and stack (error-log.js, for Workers Logs), answered without any
 * detail, as JSON on /api/* (the shape of every API error) and as text elsewhere; never stored.
 */
function internalError(url, e) {
  // eslint-disable-next-line no-console
  console.error(errorLog('worker', url, e));
  const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
  if (url.pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'internal', message: 'internal error' }), {
      status: 500, headers: { ...headers, 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
    });
  }
  return new Response('Internal error', { status: 500, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
}

/** Every answer: plain HTTP to HTTPS on the same host, then the security headers (security.js). */
async function fetchSecured(request, env, ctx) {
  const url = new URL(request.url);
  const origin = originFor(url.hostname, env);
  const https = httpsRedirect(url);
  if (https) {
    const headers = { location: https, 'x-robots-tag': 'noindex, nofollow' };
    return secured(new Response(null, { status: 301, headers }), origin);
  }
  let resp;
  try {
    resp = await handle(request, env, ctx);
  } catch (e) {
    resp = internalError(url, e);
  }
  const out = secured(resp, origin);
  // which commit answered (order 145): on every API answer, errors too
  if (!url.pathname.startsWith('/api/')) return out;
  const versioned = new Response(out.body, out);
  versioned.headers.set('x-showcase-version', versionHeader(versionOf(env)));
  return versioned;
}

export default { fetch: fetchSecured, scheduled };
