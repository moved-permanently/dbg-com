/**
 * Audit trail of both brands: who previewed, published, unpublished or reindexed which page, and
 * when, from the admin service's log of each site (GET admin.hlx.page/log/{org}/{site}/{ref}),
 * read with one key per site (role author, the lowest role with log:read; Worker secrets
 * LOG_KEY_COM and LOG_KEY_EUREX). Reads (status, GET) and network details (IP) are left out;
 * refused attempts stay in. GET /api/import/audit?since=24h&path=&user=&action=&limit= (signed
 * in or import token, import/index.js).
 *
 * The Worker's own previews and publishes (made with the site key) show the key's identity in the
 * log (helix@adobe.com). For dbg-com they are matched with what asked for them in D1 IMPORTS
 * (withSources): an approved four-eyes request (requestedBy, approvedBy), a scheduled and
 * approved one (via scheduled-four-eyes, at its publish time, since order 83), a done row of the
 * schedule sheet from before order 83, an import run or a plan run (feed, plan, startedBy).
 * `user` stays as logged; the
 * user filter (part of an address, any case) also finds requestedBy, approvedBy and startedBy.
 */
import { ApiError } from './api/http.js';
import { outbound } from './outbound.js';

const LOG = 'https://admin.hlx.page/log/moved-permanently';
const SITES = [
  { site: 'dbg-com', brand: 'Deutsche Börse Group', key: 'LOG_KEY_COM' },
  { site: 'dbg-eurex', brand: 'Eurex', key: 'LOG_KEY_EUREX' },
];
const ACTIONS = {
  'POST preview': 'preview',
  'DELETE preview': 'delete preview',
  'POST live': 'publish',
  'DELETE live': 'unpublish',
  'POST index': 'index',
  'DELETE index': 'unindex',
  'POST code': 'code',
  'POST cache': 'purge',
};
const MAX_PAGES = 5;
const MAX_SINCE = 7 * 24 * 60;
const UNITS = { m: 1, h: 60, d: 24 * 60 };

const actionOf = (e) => {
  if (e.method === 'GET') return null;
  if (e.route === 'config') return 'config';
  return ACTIONS[`${e.method} ${e.route}`] || null;
};

/** Log entries of one site as audit items, in log order; reads are left out. */
export function auditEntries(entries, site) {
  const { brand } = SITES.find((s) => s.site === site) || {};
  return (entries || [])
    .map((e) => ({ e, action: actionOf(e) }))
    .filter(({ action }) => action)
    .map(({ e, action }) => ({
      at: new Date(e.timestamp).toISOString(),
      site,
      brand: brand || site,
      action,
      path: e.path || null,
      user: e.user || null,
      status: e.status ?? null,
      ms: e.duration ?? null,
    }));
}

// what the admin log shows as user for the Worker's site key (env AUDIT_KEY_USERS, comma list)
export const KEY_USERS = ['helix@adobe.com'];
const AROUND = 2 * 60 * 1000; // decided_at and done_at are written right after the publish call
const EARLY = 30 * 1000; // an import run's preview starts a moment after its start time

const ms = (iso) => Date.parse(iso);

/** candidates for one log item: { delta, fields } */
function candidates(item, sources) {
  const t = ms(item.at);
  const same = (row) => row.path === item.path;
  const out = [];
  if (item.action === 'publish') {
    (sources.approvals || []).filter(same).forEach((r) => {
      // a scheduled, approved request publishes at its time (published_at), not at the decision
      const delta = Math.abs(t - ms(r.published_at || r.decided_at));
      if (delta > AROUND) return;
      const who = { requestedBy: r.requested_by, approvedBy: r.decided_by };
      out.push({
        delta,
        fields: r.publish_at ? { via: 'scheduled-four-eyes', scheduledAt: r.publish_at, ...who } : { via: 'four-eyes', ...who },
      });
    });
    (sources.schedule || []).filter(same).forEach((r) => {
      const delta = Math.abs(t - ms(r.done_at));
      if (delta <= AROUND) out.push({ delta, fields: { via: 'schedule', scheduledAt: r.at } });
    });
  }
  (sources.runs || []).filter(same).forEach((r) => {
    const start = ms(r.at);
    const end = start + (Number(r.total_ms) || 0);
    if (t >= start - EARLY && t <= end + AROUND) {
      const fields = { via: 'import', feed: r.feed, startedBy: r.by || null };
      if (r.plan) fields.plan = r.plan;
      out.push({ delta: Math.abs(t - start), fields });
    }
  });
  return out;
}

/**
 * The log items with where the Worker's own previews and publishes of dbg-com came from: the
 * closest of an approval, a schedule row and an import run within the tolerance. sources:
 * { approvals: [{ path, requested_by, decided_by, decided_at }], schedule: [{ path, at, done_at }],
 * runs: [{ feed, path, at, total_ms, by, plan }] }.
 */
export function withSources(items, sources = {}, { keyUsers = KEY_USERS } = {}) {
  return items.map((item) => {
    if (item.site !== 'dbg-com' || !['preview', 'publish'].includes(item.action) || !item.path) return item;
    if (item.user && !keyUsers.includes(item.user)) return item;
    const [best] = candidates(item, sources).sort((a, b) => a.delta - b.delta);
    return best ? { ...item, ...best.fields } : item;
  });
}

/** approvals, schedule rows and import runs since `sinceIso`, one batch (one round trip) */
async function readSources(env, sinceIso) {
  const db = env.IMPORTS;
  if (typeof db?.prepare !== 'function' || typeof db?.batch !== 'function') return {};
  try {
    const [approvals, schedule, runs] = await db.batch([
      db.prepare(`SELECT a.path, a.requested_by, a.decided_by, a.decided_at, s.publish_at, s.published_at
        FROM approvals a LEFT JOIN approval_schedule s ON s.approval_id = a.id
        WHERE a.status = 'approved' AND COALESCE(s.published_at, a.decided_at) >= ?`).bind(sinceIso),
      db.prepare(`SELECT path, at, done_at FROM schedule
        WHERE done_at >= ? AND status BETWEEN 200 AND 299`).bind(sinceIso),
      db.prepare(`SELECT r.feed, r.path, r.at, r.total_ms, r.by, p.plan FROM runs r
        LEFT JOIN plan_runs p ON p.at = r.at
        WHERE r.at >= ? AND r.path IS NOT NULL`).bind(sinceIso),
    ]);
    return { approvals: approvals.results, schedule: schedule.results, runs: runs.results };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('audit sources', e);
    return {};
  }
}

/** the user filter: part of the logged user, requester, approver or starter, in any case */
const userMatches = (i, user) => {
  const want = user.trim().toLowerCase();
  return [i.user, i.requestedBy, i.approvedBy, i.startedBy]
    .some((who) => typeof who === 'string' && who.toLowerCase().includes(want));
};

/** One site's log from `url` on, following its next pages (at most MAX_PAGES). */
async function siteLog(entry, url, env, page = 0) {
  const resp = await outbound(url, { headers: { authorization: `token ${env[entry.key]}` } });
  if (!resp.ok) throw new ApiError(502, 'upstream', `the ${entry.site} log answered ${resp.status}`);
  const body = await resp.json();
  const items = auditEntries(body.entries, entry.site);
  const next = body.links?.next;
  if (!next || page + 1 >= MAX_PAGES) return items;
  return [...items, ...await siteLog(entry, next, env, page + 1)];
}

/** GET /api/import/audit */
export async function auditApi(url, env) {
  if (SITES.some((s) => !env[s.key])) throw new ApiError(503, 'unavailable', 'the audit trail is not set up');
  const since = url.searchParams.get('since') || '24h';
  const m = /^(\d+)([mhd])$/.exec(since);
  if (!m || Number(m[1]) * UNITS[m[2]] > MAX_SINCE || Number(m[1]) < 1) {
    throw new ApiError(400, 'bad-request', 'since must be minutes, hours or days up to 7d, like 30m, 24h or 7d');
  }
  const path = url.searchParams.get('path');
  const user = url.searchParams.get('user');
  const action = url.searchParams.get('action');
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), 1000);
  // the sources a little further back than the log: a run starts before its publish
  const sinceIso = new Date(Date.now() - (Number(m[1]) * UNITS[m[2]] + 5) * 60000).toISOString();
  const [logs, sources] = await Promise.all([
    Promise.all(SITES.map((s) => siteLog(s, `${LOG}/${s.site}/main?since=${since}`, env))),
    readSources(env, sinceIso),
  ]);
  const keyUsers = env.AUDIT_KEY_USERS ? env.AUDIT_KEY_USERS.split(',').map((u) => u.trim()) : KEY_USERS;
  const items = withSources(logs.flat(), sources, { keyUsers })
    .filter((i) => !path || (i.path || '').startsWith(path))
    .filter((i) => !user || userMatches(i, user))
    .filter((i) => !action || i.action === action)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
  return { since, items };
}
