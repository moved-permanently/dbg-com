/**
 * The publish event feed (order 100): GET /api/changes (JSON) and /api/changes.atom (Atom 1.0)
 * tell downstream systems (search, intranet, archives) when a page of either brand was published
 * or unpublished. Built from each site's admin log, read with the log keys the change log and the
 * four-eyes check already use (GET admin.hlx.page/log/... with from/to; LOG_KEY_COM and
 * LOG_KEY_EUREX).
 * An entry has path, URL on the brand host, action, time, brand and language, and nothing else:
 * no user, e-mail or other personal data of the log is ever copied. Previews, sheets, media and the
 * exclusions of helix-query.yaml (library, fragments, drafts, migration-status, nav, footer,
 * variants, darksite) stay out. Filters: since (ISO, default the last 24 h, at most 7 days back),
 * brand, lang; newest first, at most 200. Answers are cached 60 s; the log reads per site and
 * minute-rounded window too, so polling clients do not multiply them.
 * Unit tests: test/dbg-edge-changes.test.mjs.
 */
import { ApiError } from './api/http.js';
import { outbound } from './outbound.js';

const LOG = 'https://admin.hlx.page/log/moved-permanently';
export const SITES = {
  'dbg-com': { brand: 'dbg', host: 'https://deutsche-boerse.goeslive.today', key: 'LOG_KEY_COM' },
  'dbg-eurex': { brand: 'eurex', host: 'https://eurex.goeslive.today', key: 'LOG_KEY_EUREX' },
};
const SITE_OF = { dbg: 'dbg-com', eurex: 'dbg-eurex' };
export const MAX_CHANGES = 200;
const DAY = 24 * 3600 * 1000;
const MAX_BACK = 7 * DAY;
const MAX_PAGES = 10;
const CACHE_S = 60;

// the exclusions of helix-query.yaml, as path tests
const EXCLUDED = [
  /^\/library(\/|$)/, /^\/fragments(\/|$)/, /^\/drafts(\/|$)/, /^\/migration-status(\/|$)/,
  /(^|\/)nav$/, /(^|\/)footer$/, /-variante-[^/]*$/, /(^|\/)darksite$/,
];

/** a page path that belongs in the feed: no file extension (sheets, media), not excluded */
export function isPublicPage(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.includes('..') || path.includes('//')) return false;
  const last = path.slice(path.lastIndexOf('/') + 1);
  if (last.includes('.')) return false;
  return !EXCLUDED.some((re) => re.test(path));
}

const langOf = (path) => /^\/[a-z]+-(de|en)(?:\/|$)/.exec(path)?.[1] ?? null;

/**
 * The feed entries of one site's log entries: successful POST live (publish) and DELETE live
 * (unpublish) of pages, also for each path of a bulk job; only the fields below are copied
 */
export function changeEntries(entries, site) {
  const { brand, host } = SITES[site];
  return (entries || []).flatMap((e) => {
    if (e?.route !== 'live' || Number(e.status) < 200 || Number(e.status) >= 300) return [];
    const method = String(e.method || '').toUpperCase();
    const action = { POST: 'publish', DELETE: 'unpublish' }[method];
    if (!action) return [];
    const at = new Date(Number.isFinite(Number(e.timestamp)) ? Number(e.timestamp) : e.timestamp);
    if (Number.isNaN(at.getTime())) return [];
    const paths = Array.isArray(e.paths) ? e.paths : [e.path];
    return paths.filter(isPublicPage).map((path) => ({
      brand, action, path, url: `${host}${path}`, lang: langOf(path), at: at.toISOString(),
    }));
  });
}

/** the request's filters: { since (ISO), brands, lang, clamped }; ApiError 400 for bad values */
export function changesQuery(url, now = Date.now()) {
  const p = url.searchParams;
  const raw = p.get('since');
  let since = now - DAY;
  if (raw !== null && raw !== '') {
    const t = Date.parse(raw);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) || Number.isNaN(t)) {
      throw new ApiError(400, 'bad-request', 'since must be an ISO time, for example 2026-12-01T10:00:00Z');
    }
    since = t;
  }
  const clamped = since < now - MAX_BACK;
  if (clamped) since = now - MAX_BACK;
  const brand = p.get('brand');
  if (brand && !SITE_OF[brand]) throw new ApiError(400, 'bad-request', 'brand must be dbg or eurex');
  const lang = p.get('lang');
  if (lang && !['de', 'en'].includes(lang)) throw new ApiError(400, 'bad-request', 'lang must be de or en');
  return {
    since: new Date(since).toISOString(), brands: brand ? [brand] : ['dbg', 'eurex'], lang: lang || null, clamped,
  };
}

/**
 * the entries newer than since, of the brands and language asked, newest first, at most 200;
 * with { withTotal: true } also how many matched: { items, total }
 */
export function selectChanges(list, { since, brands, lang }, { withTotal = false } = {}) {
  const from = Date.parse(since);
  const matched = list
    .filter((e) => Date.parse(e.at) > from && brands.includes(e.brand))
    .filter((e) => !lang || e.lang === lang)
    .sort((a, b) => b.at.localeCompare(a.at) || a.path.localeCompare(b.path));
  const items = matched.slice(0, MAX_CHANGES);
  return withTotal ? { items, total: matched.length } : items;
}

const xml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[c]));

/** the entries as an Atom 1.0 feed; `updated` is the newest entry's time, else the given time */
export function atomFeed(entries, { self, updated }) {
  const newest = entries[0]?.at || updated;
  const items = entries.map((e) => [
    '  <entry>',
    `    <id>tag:goeslive.today,2026:${xml(e.brand)}:${xml(e.action)}:${xml(e.path)}:${xml(e.at)}</id>`,
    `    <title>${e.action === 'publish' ? 'Published' : 'Unpublished'}: ${xml(e.path)}</title>`,
    `    <updated>${xml(e.at)}</updated>`,
    `    <link href="${xml(e.url)}"/>`,
    `    <category term="${xml(e.action)}"/>`,
    `    <category term="${xml(e.brand)}" label="brand"/>`,
    ...(e.lang ? [`    <category term="${xml(e.lang)}" label="lang"/>`] : []),
    '  </entry>',
  ].join('\n'));
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '  <id>tag:goeslive.today,2026:changes</id>',
    '  <title>Published and unpublished pages: Deutsche Börse Group and Eurex (showcase)</title>',
    `  <updated>${xml(newest)}</updated>`,
    `  <link rel="self" href="${xml(self)}"/>`,
    '  <author><name>Deutsche Börse Group showcase</name></author>',
    ...items,
    '</feed>',
    '',
  ].join('\n');
}

// eslint-disable-next-line no-restricted-globals
const cacheOf = (env) => env.CHANGES_CACHE || (typeof caches === 'undefined' ? null : caches.default);
const minute = (t, up = false) => {
  const m = up ? Math.ceil(t / 60000) : Math.floor(t / 60000);
  return new Date(m * 60000).toISOString();
};

const HOUR = 3600 * 1000;

/**
 * one site's feed entries since `fromMs` (at least), its log read kept 60 s from when it was read
 * (order 113): the read starts at the hour `fromMs` falls in and ends at the next full minute, and
 * its key is the site and that hour, so every request of the next 60 s whose window starts in that
 * hour uses it (the default window, the last 24 h, moves by the minute but stays in its hour for an
 * hour); selectChanges cuts each answer to its own since. Before, the key was the minute-rounded
 * window, so a read lived only to the end of its minute.
 */
async function siteChanges(env, site, fromMs, toMs, ctx) {
  const from = new Date(Math.floor(fromMs / HOUR) * HOUR).toISOString();
  const to = minute(toMs, true);
  const cache = cacheOf(env);
  const id = `https://changes.cache/${site}?from=${encodeURIComponent(from)}`;
  const hit = cache ? await cache.match(id).catch(() => null) : null;
  const kept = hit ? await hit.json().catch(() => null) : null;
  // the Cache API ends the entry after its max-age; the read time makes that explicit
  if (kept && Date.now() - kept.readAt < CACHE_S * 1000) return kept;
  const read = async (url, page) => {
    const resp = await outbound(url, { headers: { authorization: `token ${env[SITES[site].key]}` } });
    if (!resp.ok) throw new ApiError(502, 'upstream', `the ${site} log answered ${resp.status}`);
    const body = await resp.json();
    // only the feed's own fields are kept from here on: nothing personal reaches the cache
    const mine = changeEntries(body.entries, site);
    const next = body.links?.next;
    if (!next || page + 1 >= MAX_PAGES) return { items: mine, truncated: Boolean(next) };
    const rest = await read(next, page + 1);
    return { items: [...mine, ...rest.items], truncated: rest.truncated };
  };
  const readAt = Date.now();
  const result = { ...await read(`${LOG}/${site}/main?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, 0), readAt };
  if (cache) {
    const put = cache.put(id, new Response(JSON.stringify(result), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${CACHE_S}` },
    })).catch(() => {});
    // after the answer only through waitUntil (the runtime cancels other open promises: until
    // order 113 /api/changes, called without ctx, never kept a read); without ctx, before it
    if (ctx?.waitUntil) ctx.waitUntil(put);
    else await put;
  }
  return result;
}

/** the changes for a request: { since, truncated, items, meta } (route answer, see api/index.js) */
export async function changes(url, env, ctx = null) {
  const query = changesQuery(url);
  const sites = query.brands.map((b) => SITE_OF[b]);
  if (sites.some((s) => !env[SITES[s].key])) throw new ApiError(503, 'unavailable', 'the publish event feed is not set up');
  const now = Date.now();
  const from = Date.parse(query.since);
  const parts = await Promise.all(sites.map((s) => siteChanges(env, s, from, now, ctx)));
  const { items, total } = selectChanges(parts.flatMap((p) => p.items), query, { withTotal: true });
  return {
    body: {
      since: query.since,
      truncated: query.clamped || total > items.length || parts.some((p) => p.truncated),
      items,
    },
    meta: {
      source: 'Admin logs of the brand sites (publish and unpublish)', asOf: new Date(now).toISOString(), delayMinutes: null, mock: false,
    },
    maxAge: CACHE_S,
  };
}
