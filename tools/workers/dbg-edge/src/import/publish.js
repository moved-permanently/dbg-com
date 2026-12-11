/**
 * An import's own pages (order 162, as the feed import of index.js does it): the page's markup is
 * stored in D1 docs (the site's overlay serves it to the admin service under /dbg-de/feeds/), then
 * previewed and published with the site API key and checked on aem.live. Only paths under
 * /dbg-de/feeds/ are written here, and since order 167 the IR announcement details (one segment
 * under one of the three IR lists, DE and EN: announcements.js). Since order 203 the Eurex
 * circulars too, on dbg-eurex with its own key (ADMIN_API_KEY_EUREX, a site API key of dbg-eurex
 * with role basic_publish) through dbg-eurex's overlay; without that key nothing is published.
 * Since order 209 also the daily trading-volume pages of dbg-eurex (trading-pages.js).
 */
import { ApiError } from '../api/http.js';
import { outbound } from '../outbound.js';
import { FEED_PREFIX } from './render.js';
import { announcementKind } from './announcements.js';
import { circularKind } from './circulars.js';
import { tradingVolumeKind } from './trading-pages.js';

/**
 * a path an import may write: under /dbg-de/feeds/, an IR announcement, a Eurex circular, or
 * (order 209) a daily trading-volume page of dbg-eurex
 */
export const publishable = (path) => String(path).startsWith(FEED_PREFIX)
  || Boolean(announcementKind(path)) || Boolean(circularKind(path))
  || Boolean(tradingVolumeKind(path));

const ADMIN = 'https://admin.hlx.page';
const SITES = {
  'dbg-com': { key: 'ADMIN_API_KEY', live: 'https://main--dbg-com--moved-permanently.aem.live' },
  'dbg-eurex': { key: 'ADMIN_API_KEY_EUREX', live: 'https://main--dbg-eurex--moved-permanently.aem.live' },
};
/**
 * the site a path an import writes is on (order 203: the circulars, order 209: the trading volumes
 * on dbg-eurex)
 */
export const siteOf = (path) => (circularKind(path) || tradingVolumeKind(path) ? 'dbg-eurex' : 'dbg-com');
/** whether the Worker has the publish key of a path's site */
export const canPublish = (env, path) => Boolean(env[SITES[siteOf(path)].key]);

const admin = (env, op, path, fetcher) => fetcher(`${ADMIN}/${op}/moved-permanently/${siteOf(path)}/main${path}`, {
  method: 'POST',
  headers: {
    authorization: `token ${env[SITES[siteOf(path)].key]}`,
    'x-content-source-authorization': `Bearer ${env.OVERLAY_TOKEN}`,
  },
});

/** stores, previews and publishes one page; { ok, preview, publish } with the admin statuses */
export async function publishPage(env, page, feed, step = () => {}, fetcher = outbound) {
  if (!publishable(page.path)) throw new ApiError(500, 'internal', `${page.path} is not under ${FEED_PREFIX} nor an IR announcement or Eurex circular`);
  await env.IMPORTS.prepare(`INSERT INTO docs (path, feed, title, html, created) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET title = excluded.title, html = excluded.html, created = excluded.created`)
    .bind(page.path, feed, page.title, page.html, new Date().toISOString()).run();
  step('store', { path: page.path });
  if (!canPublish(env, page.path)) return { ok: false, preview: null, publish: null };
  const LIVE = SITES[siteOf(page.path)].live;
  const preview = await admin(env, 'preview', page.path, fetcher);
  step('preview', { status: preview.status });
  if (!preview.ok) return { ok: false, preview: preview.status, publish: null };
  const live = await admin(env, 'live', page.path, fetcher);
  step('publish', { status: live.status });
  if (live.ok) {
    const check = await fetcher(`${LIVE}${page.path}`, { headers: { 'cache-control': 'no-cache' } });
    step('verify', { status: check.status });
  }
  return {
    ok: live.ok, preview: preview.status, publish: live.status, live: `${LIVE}${page.path}`,
  };
}
