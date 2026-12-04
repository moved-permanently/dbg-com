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
 * brand, lang, type (order 167b: page by default, announcement, all); newest first, at most
 * 200. Answers are cached 60 s; the log reads per site and
 * minute-rounded window too, so polling clients do not multiply them.
 * Unit tests: test/dbg-edge-changes.test.mjs.
 */
import { ApiError } from './api/http.js';
import { isOwnKey } from './api/own-key.js';
import { readCopies, copyAnswer, COPY_MAX_AGE_S } from './changes-copy.js';
import { announcementKind } from './import/announcements.js';
import { circularKind } from './import/circulars.js';
import {
  SITES, isPublicPage, changeEntries, readSiteLog, minute,
} from './changes-log.js';

// the log side lives in changes-log.js since order 142; these stay importable from here
export {
  SITES, isPublicPage, changeEntries, readSiteLog,
};

const SITE_OF = { dbg: 'dbg-com', eurex: 'dbg-eurex' };
export const MAX_CHANGES = 200;
const DAY = 24 * 3600 * 1000;
const MAX_BACK = 7 * DAY;
const CACHE_S = 60;

/**
 * an entry's type (order 167b): announcement for an IR notice the import plan copies from www (a
 * detail under one of the three IR lists, DE and EN; about 1,000 publishes over its backfill),
 * else page. From the path, so the stored copies of the feed need no change.
 */
export const changeType = (e) => {
  if (e.brand === 'dbg' && announcementKind(e.path)) return 'announcement';
  // order 203: a Eurex circular the circulars plan copies (EN and DE)
  if (e.brand === 'eurex' && circularKind(e.path)) return 'circular';
  return 'page';
};
export const CHANGE_TYPES = ['page', 'announcement', 'circular', 'all'];

/**
 * how close to the plan's refresh of a path a publish of it is that refresh (order 190): a refresh
 * publishes the copy's unchanged text again with the IR sign-up teaser, so it is no change
 */
export const REFRESH_WINDOW_MS = 10 * 60000;

/** the entries without the plan's refreshes ([{ path, at }]): publishes within REFRESH_WINDOW_MS */
export function withoutRefreshes(items, refreshes) {
  if (!refreshes?.length) return items;
  const byPath = new Map();
  refreshes.forEach((r) => byPath.set(r.path, [...(byPath.get(r.path) || []), Date.parse(r.at)]));
  return items.filter((e) => e.action !== 'publish' || !(byPath.get(e.path) || [])
    .some((t) => Math.abs(Date.parse(e.at) - t) <= REFRESH_WINDOW_MS));
}

/** the plan's refreshes since `fromMs` (order 190), [] before its table exists or without D1 */
async function refreshesSince(env, fromMs) {
  if (!env.IMPORTS) return [];
  try {
    const { results } = await env.IMPORTS.prepare(`SELECT path, refreshed AS at FROM announcement_pages
      WHERE refreshed IS NOT NULL AND refreshed >= ?`).bind(new Date(fromMs - REFRESH_WINDOW_MS).toISOString()).all();
    return results || [];
  } catch {
    return [];
  }
}

/** the request's filters: { since (ISO), brands, lang, type, clamped }; ApiError 400 when bad */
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
  if (brand && !isOwnKey(SITE_OF, brand)) throw new ApiError(400, 'bad-request', 'brand must be dbg or eurex');
  const lang = p.get('lang');
  if (lang && !['de', 'en'].includes(lang)) throw new ApiError(400, 'bad-request', 'lang must be de or en');
  const type = p.get('type') || 'page';
  if (!CHANGE_TYPES.includes(type)) throw new ApiError(400, 'bad-request', 'type must be page, announcement, circular or all');
  return {
    since: new Date(since).toISOString(), brands: brand ? [brand] : ['dbg', 'eurex'], lang: lang || null, type, clamped,
  };
}

/**
 * the entries newer than since, of the brands, language and type asked (type all, or none given:
 * both), each with its type, newest first, at most 200 (cut after the filters, so the notices
 * never push pages out of the default view); with { withTotal: true } also how many matched:
 * { items, total }
 */
export function selectChanges(list, {
  since, brands, lang, type = 'all',
}, { withTotal = false } = {}) {
  const from = Date.parse(since);
  const matched = list
    .filter((e) => Date.parse(e.at) > from && brands.includes(e.brand))
    .filter((e) => !lang || e.lang === lang)
    .map((e) => ({ ...e, type: changeType(e) }))
    .filter((e) => type === 'all' || e.type === type)
    .sort((a, b) => b.at.localeCompare(a.at) || a.path.localeCompare(b.path));
  const items = matched.slice(0, MAX_CHANGES);
  return withTotal ? { items, total: matched.length } : items;
}

/**
 * why an answer is truncated (order 175): since (clamped to 7 days back), limit (more than 200
 * matched: ask with a later since or a filter), log (the admin log read stopped at its page cap,
 * so entries of the window may be missing); [] when it is complete
 */
export function truncationReasons({
  clamped, total, shown, logCut,
}) {
  return [clamped && 'since', total > shown && 'limit', logCut && 'log'].filter(Boolean);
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
    ...(e.type ? [`    <category term="${xml(e.type)}" label="type"/>`] : []),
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
  const readAt = Date.now();
  const result = { ...await readSiteLog(env, site, Date.parse(from), Date.parse(to)), readAt };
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
  // the cron's ready copy (order 142) when it is fresh and reaches back to since; else the logs
  const maxAge = Number(env.CHANGES_COPY_MAX_AGE_S) || COPY_MAX_AGE_S;
  const copy = copyAnswer(await readCopies(env), query, now, maxAge);
  const parts = copy
    ? copy.parts
    : await Promise.all(sites.map((s) => siteChanges(env, s, from, now, ctx)));
  const readAt = copy ? copy.readAt : Math.min(...parts.map((p) => p.readAt ?? now));
  const ageSeconds = copy ? copy.ageSeconds : Math.max(0, Math.round((now - readAt) / 1000));
  // order 190: the import plan's refreshes are no change
  const refreshes = await refreshesSince(env, from);
  const entries = withoutRefreshes(parts.flatMap((p) => p.items), refreshes);
  const { items, total } = selectChanges(entries, query, { withTotal: true });
  const truncatedBy = truncationReasons({
    clamped: query.clamped, total, shown: items.length, logCut: parts.some((p) => p.truncated),
  });
  return {
    body: {
      since: query.since,
      truncated: truncatedBy.length > 0,
      truncatedBy,
      items,
    },
    // asOf: when the logs were read; ageSeconds: how long ago (0 for a read just now)
    meta: {
      source: 'Admin logs of the brand sites (publish and unpublish)', asOf: new Date(readAt).toISOString(), delayMinutes: null, mock: false, ageSeconds,
    },
    // the age for the Atom feed too (it has no meta), exposed to browsers (conditional.js)
    headers: { 'x-changes-age': String(ageSeconds) },
    maxAge: CACHE_S,
  };
}
