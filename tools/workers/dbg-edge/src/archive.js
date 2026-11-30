/**
 * Page archive: every published version of every page of the group site, so any page can be
 * shown as it was at any time. The cron (every minute) reads the live query index uncached and
 * copies each page whose lastModified is newer than its last copy, oldest first and at most
 * ARCHIVE_BATCH (default 20) per run, into D1 IMPORTS (table archive). The index keeps a row as it
 * was when only the body of a page changed, so each run also asks ARCHIVE_PROBE (default 30) of
 * the archived pages in turn for their live last-modified time (HEAD). A page whose HTML did not
 * change is no new version. The index's lastModified
 * is when the content was last previewed; a version is valid from when it was published (the
 * admin service's live.lastModified, read with the site key) until the next one, or from the
 * preview time when the admin service does not answer. Code, styles and fragments are not
 * archived: an archived page renders with today's code and header.
 *
 *   GET /api/archive?path=/dbg-de/media            versions, newest first
 *   GET /api/archive?path=/dbg-de/media&at=<ISO>   the version valid at that time, with its url
 *   GET /_archive/{id}{path}                        that version as a page, with a notice on top
 */
import { ApiError } from './api/http.js';
import { GATED_PREFIX } from './gate.js';

const LIVE = 'https://main--dbg-com--moved-permanently.aem.live';
const STATUS = 'https://admin.hlx.page/status/moved-permanently/dbg-com/main';
const HOST = 'https://deutsche-boerse.goeslive.today';
const BATCH = 20;
const PROBE = 30;
const CLOSED = [GATED_PREFIX, '/drafts/', '/library/'];

const closed = (path) => CLOSED.some((p) => path.startsWith(p));

async function sha256(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const titleOf = (html) => {
  const m = /<title>([\s\S]*?)<\/title>/.exec(html);
  return m ? m[1].trim() : null;
};

/** When the page now live was published (seconds), from the admin service; null if unknown. */
async function publishedAt(path, env) {
  if (!env.ADMIN_API_KEY) return null;
  try {
    const resp = await fetch(`${STATUS}${path}`, { headers: { authorization: `token ${env.ADMIN_API_KEY}` } });
    if (!resp.ok) return null;
    const time = Date.parse((await resp.json())?.live?.lastModified);
    return Number.isNaN(time) ? null : Math.floor(time / 1000);
  } catch (e) {
    return null;
  }
}

/** Last-modified time (seconds) of the live page, or null. */
async function liveModified(path) {
  const resp = await fetch(`${LIVE}${path}`, { method: 'HEAD', headers: { 'cache-control': 'no-cache' } });
  if (!resp.ok) return null;
  const time = Date.parse(resp.headers.get('last-modified'));
  return Number.isNaN(time) ? null : Math.floor(time / 1000);
}

/** The archived pages to ask this run: ARCHIVE_PROBE of them, in turn from minute to minute. */
function probeTurn(paths, env, now) {
  const size = Math.min(Number(env.ARCHIVE_PROBE) || PROBE, paths.length);
  if (!size) return [];
  const start = (Math.floor(now.getTime() / 60000) * size) % paths.length;
  return Array.from({ length: size }, (_, i) => paths[(start + i) % paths.length]);
}

/** One cron run: copy the pages that changed since their last copy. */
export async function captureArchive(env, now = new Date()) {
  if (!env.IMPORTS) return [];
  const resp = await fetch(`${LIVE}/query-index.json?limit=10000`, {
    headers: { 'cache-control': 'no-cache' },
    cf: { cacheTtlByStatus: { '200-299': 0, '300-599': 0 }, cacheEverything: true },
  });
  if (!resp.ok) throw new Error(`query index answered ${resp.status}`);
  const { data = [] } = await resp.json();
  const { results } = await env.IMPORTS.prepare('SELECT path, MAX(last_modified) AS lm FROM archive GROUP BY path')
    .bind().all();
  const known = new Map(results.map((r) => [r.path, r.lm]));
  const listed = data
    .map((row) => ({ path: row.path, lastModified: Number(row.lastModified) || 0 }))
    .filter((row) => row.path && !closed(row.path)
      && row.lastModified > (known.get(row.path) ?? 0));
  const seen = new Set(listed.map((row) => row.path));
  const others = [...known.keys()].filter((p) => !seen.has(p) && !closed(p)).sort();
  const asked = probeTurn(others, env, now);
  const live = await Promise.all(asked.map(async (path) => ({
    path, lastModified: await liveModified(path),
  })));
  const edited = live.filter((row) => row.lastModified && row.lastModified > known.get(row.path));
  const todo = [...listed, ...edited]
    .sort((a, b) => a.lastModified - b.lastModified)
    .slice(0, Number(env.ARCHIVE_BATCH) || BATCH);
  const copied = [];
  await todo.reduce((prev, row) => prev.then(async () => {
    const page = await fetch(`${LIVE}${row.path}`, { headers: { 'cache-control': 'no-cache' } });
    if (!page.ok) return;
    const html = await page.text();
    const sha = await sha256(html);
    const last = await env.IMPORTS.prepare(`SELECT id, sha FROM archive WHERE path = ?
      ORDER BY last_modified DESC LIMIT 1`).bind(row.path).first();
    if (last && last.sha === sha) {
      // same page under a newer last-modified (a site-wide change): remember it, no new version
      await env.IMPORTS.prepare('UPDATE archive SET last_modified = ? WHERE id = ?')
        .bind(row.lastModified, last.id).run();
      return;
    }
    const published = await publishedAt(row.path, env);
    const values = [row.path, row.lastModified, published, new Date().toISOString(), titleOf(html),
      sha, html];
    await env.IMPORTS.prepare(`INSERT OR IGNORE INTO archive (path, last_modified, published_at, captured_at,
      title, sha, html) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(...values).run();
    copied.push(row.path);
  }), Promise.resolve());
  return copied;
}

// publish time where known, else the preview time
const VALID = 'COALESCE(published_at, last_modified)';

const version = (r) => ({
  id: r.id,
  title: r.title,
  validFrom: new Date(r.valid * 1000).toISOString(),
  capturedAt: r.captured_at,
  sha: r.sha,
  url: `${HOST}/_archive/${r.id}${r.path}`,
});

/** GET /api/archive?path=&at= */
export async function archiveApi(url, env) {
  const path = url.searchParams.get('path');
  if (!path || !path.startsWith('/')) {
    throw new ApiError(400, 'bad-request', 'path is required and starts with /');
  }
  if (!env.IMPORTS) throw new ApiError(503, 'unavailable', 'the archive is not set up');
  const meta = {
    source: 'Archive of the published pages', asOf: new Date().toISOString(), delayMinutes: null, mock: false,
  };
  const at = url.searchParams.get('at');
  if (at === null) {
    const { results } = await env.IMPORTS.prepare(`SELECT id, path, ${VALID} AS valid, captured_at, title, sha
      FROM archive WHERE path = ? ORDER BY valid DESC, id DESC`).bind(path).all();
    return { body: { path, items: results.map(version) }, meta, maxAge: 60 };
  }
  const time = Date.parse(at);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(at) || Number.isNaN(time)) {
    throw new ApiError(400, 'bad-request', 'at must be an ISO time, for example 2026-12-09T10:00:00Z');
  }
  const row = await env.IMPORTS.prepare(`SELECT id, path, ${VALID} AS valid, captured_at, title, sha
    FROM archive WHERE path = ? AND ${VALID} <= ? ORDER BY valid DESC, id DESC LIMIT 1`)
    .bind(path, Math.floor(time / 1000)).first();
  if (!row) throw new ApiError(404, 'not-found', `no archived version of ${path} at ${at}`);
  const body = { path, at: new Date(time).toISOString(), version: version(row) };
  return { body, meta, maxAge: 60 };
}

const berlin = (iso) => new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(iso));

/** GET /_archive/{id}{path}: the stored page with a notice. */
export async function archivePage(request, env) {
  const m = /^\/_archive\/(\d+)(\/.*)$/.exec(new URL(request.url).pathname);
  const row = m && env.IMPORTS ? await env.IMPORTS.prepare(`SELECT *, ${VALID} AS valid FROM archive WHERE id = ?`)
    .bind(Number(m[1])).first() : null;
  const headers = { 'x-robots-tag': 'noindex, nofollow' };
  if (!row || row.path !== m[2]) return new Response('Not Found', { status: 404, headers });
  const notice = '<div class="archive-notice" style="position:sticky;top:0;z-index:1000;padding:10px 16px;'
    + 'background:#ffd200;color:#000;font:600 15px/1.4 sans-serif">'
    + `Archiv: diese Seite, wie sie ab ${berlin(new Date(row.valid * 1000).toISOString())} `
    + `veröffentlicht war (kopiert ${berlin(row.captured_at)}). `
    + `<a href="${row.path}" style="color:#000099">Aktuelle Fassung</a></div>`;
  // relative media (./media_…) resolve against the page's folder, as on the live page
  const dir = row.path.slice(0, row.path.lastIndexOf('/'));
  const html = row.html.replace(/<body([^>]*)>/, (all) => `${all}${notice}`)
    .replace(/\b(src|srcset|href)="\.\//g, `$1="${dir}/`);
  return new Response(html, {
    headers: {
      ...headers,
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
