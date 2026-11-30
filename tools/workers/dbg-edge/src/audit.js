/**
 * Audit trail of both brands: who previewed, published, unpublished or reindexed which page, and
 * when, from the admin service's log of each site (GET admin.hlx.page/log/{org}/{site}/{ref}),
 * read with one key per site (role author, the lowest role with log:read; Worker secrets
 * LOG_KEY_COM and LOG_KEY_EUREX). Reads (status, GET) and network details (IP) are left out;
 * refused attempts stay in. GET /api/import/audit?since=24h&path=&user=&action=&limit= (signed
 * in or import token, import/index.js).
 */
import { ApiError } from './api/http.js';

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

/** One site's log from `url` on, following its next pages (at most MAX_PAGES). */
async function siteLog(entry, url, env, page = 0) {
  const resp = await fetch(url, { headers: { authorization: `token ${env[entry.key]}` } });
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
  const logs = await Promise.all(SITES.map((s) => siteLog(s, `${LOG}/${s.site}/main?since=${since}`, env)));
  const items = logs.flat()
    .filter((i) => !path || (i.path || '').startsWith(path))
    .filter((i) => !user || i.user === user)
    .filter((i) => !action || i.action === action)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
  return { since, items };
}
