/**
 * The admin log side of the publish event feed (orders 100, 142): the two sites, which log entries
 * are feed entries (pages only, the exclusions of helix-query.yaml, nothing personal copied) and
 * the paged log read. Used by changes.js (the live read) and changes-copy.js (the cron's copy).
 * Unit tests: test/dbg-edge-changes.test.mjs, test/dbg-edge-changes-copy.test.mjs.
 */
import { ApiError } from './api/http.js';
import { outbound } from './outbound.js';

const LOG = 'https://admin.hlx.page/log/moved-permanently';
export const SITES = {
  'dbg-com': { brand: 'dbg', host: 'https://deutsche-boerse.goeslive.today', key: 'LOG_KEY_COM' },
  'dbg-eurex': { brand: 'eurex', host: 'https://eurex.goeslive.today', key: 'LOG_KEY_EUREX' },
};
const MAX_PAGES = 10;

export const minute = (t, up = false) => {
  const m = up ? Math.ceil(t / 60000) : Math.floor(t / 60000);
  return new Date(m * 60000).toISOString();
};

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

/**
 * one site's feed entries between fromMs and toMs (the next full minute), page by page up to
 * MAX_PAGES: { items, truncated }. Only the feed's own fields leave here (changeEntries): nothing
 * personal of the log reaches a cache or the copy (order 142, changes-copy.js).
 */
export async function readSiteLog(env, site, fromMs, toMs) {
  const read = async (url, page) => {
    const resp = await outbound(url, { headers: { authorization: `token ${env[SITES[site].key]}` } });
    if (!resp.ok) throw new ApiError(502, 'upstream', `the ${site} log answered ${resp.status}`);
    const body = await resp.json();
    const mine = changeEntries(body.entries, site);
    const next = body.links?.next;
    if (!next || page + 1 >= MAX_PAGES) return { items: mine, truncated: Boolean(next) };
    const rest = await read(next, page + 1);
    return { items: [...mine, ...rest.items], truncated: rest.truncated };
  };
  const from = new Date(fromMs).toISOString();
  return read(`${LOG}/${site}/main?from=${encodeURIComponent(from)}&to=${encodeURIComponent(minute(toMs, true))}`, 0);
}
