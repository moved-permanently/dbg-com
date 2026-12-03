/**
 * A ready copy of the publish event feed (order 142). A cold GET /api/changes read both sites'
 * admin logs for the last 24 hours, page by page (0.5 to 2 s; the 60 s read cache of order 113 is
 * per Cloudflare location and only helps the next minute). The minute cron now keeps, per site,
 * the feed entries of that window in D1 (IMPORTS, table changes_copy, one row per site), and a
 * request answers from it when the copy is at most COPY_MAX_AGE_S (180 s: three missed cron
 * minutes) old and reaches back to the request's since; else the live read as before.
 *
 * D1 rather than the Cache API: the cron runs in one Cloudflare location, the Cache API is per
 * location, so a copy there would help only requests that land where the cron ran; D1 is the
 * same everywhere and one indexed read (both rows in one query) costs tens of milliseconds.
 *
 * The cron reads only what is new: from 2 minutes before its last read (the overlap is merged
 * once); the whole window again every hour, after 10 minutes without a run, or when a read was
 * cut off (MAX_PAGES), so a gap heals. Only the feed's own fields are stored (changeEntries):
 * nothing personal of the log. Reads never create the table (the cron does).
 * Tests: test/dbg-edge-changes-copy.test.mjs.
 */

import { SITES, readSiteLog, MAX_LOG_PAGES } from './changes-log.js';

export { MAX_LOG_PAGES };

/**
 * room in a site's admin log for more publishes of the import plan's refreshes (order 190): its
 * last full read (the 24 h window) needed fewer than MAX_LOG_PAGES - keep pages and was not cut,
 * so /api/changes keeps reading the whole window. { pages, room }; no copy yet: room
 */
export function logRoom(copy, { keep = 2 } = {}) {
  const f = copy?.fullLog;
  if (!f) return { pages: null, room: true };
  const pages = (f.pages || []).length;
  return { pages, room: !f.cut && pages < MAX_LOG_PAGES - keep };
}

export const COPY_MAX_AGE_S = 180;
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const FULL_EVERY = HOUR;
const STALE_AFTER = 10 * 60000;
const OVERLAP = 2 * 60000;
const TABLE = 'CREATE TABLE IF NOT EXISTS changes_copy (site TEXT PRIMARY KEY, body TEXT NOT NULL)';

/** where the copy's window starts: the hour 24 h ago (as the live read, order 113) */
export const copyWindowStart = (now) => Math.floor((now - DAY) / HOUR) * HOUR;

/** what the next refresh reads: { full, from } */
export function refreshPlan(copy, now) {
  const full = !copy || now - copy.readAt > STALE_AFTER || now - (copy.fullAt || 0) > FULL_EVERY
    || Boolean(copy.truncated);
  return { full, from: full ? copyWindowStart(now) : copy.readAt - OVERLAP };
}

const key = (e) => `${e.brand}|${e.action}|${e.path}|${e.at}`;

const logOf = (fresh, now) => ({
  at: new Date(now).toISOString(), pages: fresh.log?.pages || [], cut: Boolean(fresh.log?.cut),
});

/**
 * the copy after a read: { fromMs, readAt, fullAt, truncated, items, fullLog, lastLog }, newest
 * first, the window; fullLog: the counts of the last full read (order 175), lastLog of this read
 */
export function mergeCopy(copy, fresh, { now, fromMs, full }) {
  const seen = new Set();
  const items = [...(fresh.items || []), ...(full ? [] : copy?.items || [])]
    .filter((e) => Date.parse(e.at) >= fromMs && !seen.has(key(e)) && seen.add(key(e)))
    .sort((a, b) => b.at.localeCompare(a.at) || a.path.localeCompare(b.path));
  return {
    fromMs,
    readAt: now,
    fullAt: full ? now : copy?.fullAt ?? null,
    truncated: Boolean(fresh.truncated),
    items,
    fullLog: full ? logOf(fresh, now) : copy?.fullLog ?? null,
    lastLog: logOf(fresh, now),
  };
}

/**
 * the public counts of the copies (order 175, in /api/status): per site when it was read, where
 * its window starts, how many feed entries it holds, and its last full read: pages, log entries
 * per page, the oldest and newest entry reached, cut (the 10-page cap stopped it); nothing else
 */
export function copyLogStatus(copies) {
  return Object.fromEntries(Object.entries(copies || {}).map(([site, c]) => {
    const f = c.fullLog;
    const times = (f?.pages || []).flatMap((p) => [p.oldest, p.newest]).filter(Boolean).sort();
    return [site, {
      readAt: new Date(c.readAt).toISOString(),
      windowFrom: new Date(c.fromMs).toISOString(),
      entries: (c.items || []).length,
      fullRead: f ? {
        at: f.at,
        pages: f.pages.length,
        entriesPerPage: f.pages.map((p) => p.entries),
        oldest: times[0] ?? null,
        newest: times.at(-1) ?? null,
        cut: f.cut,
      } : null,
    }];
  }));
}

const SITE_OF = { dbg: 'dbg-com', eurex: 'dbg-eurex' };

/**
 * the answer from the copies ({ site: copy }) for a query ({ since, brands }): { parts, readAt,
 * ageSeconds } (the oldest copy counts), or null when a site's copy is missing, older than
 * maxAgeS or does not reach back to since
 */
export function copyAnswer(copies, query, now, maxAgeS = COPY_MAX_AGE_S) {
  if (!copies) return null;
  const since = Date.parse(query.since);
  const parts = query.brands.map((b) => copies[SITE_OF[b]]);
  if (parts.some((c) => !c || now - c.readAt > maxAgeS * 1000 || since < c.fromMs)) return null;
  const readAt = Math.min(...parts.map((c) => c.readAt));
  return { parts, readAt, ageSeconds: Math.max(0, Math.round((now - readAt) / 1000)) };
}

/** the stored copies { site: copy }, or null (no D1, no table yet, a failed read) */
export async function readCopies(env) {
  if (!env.IMPORTS) return null;
  try {
    const { results } = await env.IMPORTS.prepare('SELECT site, body FROM changes_copy').bind().all();
    return Object.fromEntries((results || []).map((r) => [r.site, JSON.parse(r.body)]));
  } catch {
    return null;
  }
}

/**
 * Cron (every minute): each site's copy brought up to date, one site after the other. `readLog`
 * (env, site, fromMs, toMs) -> { items, truncated }: the log read of changes-log.js by default.
 */
export async function refreshChangesCopy(env, now = Date.now(), readLog = null) {
  if (!env.IMPORTS) return;
  const read = readLog || readSiteLog;
  const sites = Object.keys(SITES).filter((s) => env[SITES[s].key]);
  if (!sites.length) return;
  await env.IMPORTS.prepare(TABLE).bind().run();
  const copies = (await readCopies(env)) || {};
  // eslint-disable-next-line no-restricted-syntax
  for (const site of sites) {
    const plan = refreshPlan(copies[site], now);
    // eslint-disable-next-line no-await-in-loop
    const fresh = await read(env, site, plan.from, now);
    const next = mergeCopy(copies[site], fresh, {
      now, fromMs: copyWindowStart(now), full: plan.full,
    });
    // eslint-disable-next-line no-await-in-loop
    await env.IMPORTS.prepare('INSERT INTO changes_copy (site, body) VALUES (?, ?) ON CONFLICT(site) DO UPDATE SET body = excluded.body')
      .bind(site, JSON.stringify(next)).run();
  }
}
