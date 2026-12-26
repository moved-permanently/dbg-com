/**
 * Feed import for the showcase: a feed item becomes a live Edge Delivery page within seconds,
 * without an authoring tool in between.
 *
 * POST /api/import/{eqs|figures} (signed-in session or IMPORT_TOKEN): parse the item (or a demo
 * item), render it as Edge Delivery markup, store it in D1 (IMPORTS), then preview and publish the
 * path with the site API key (role basic_publish). The admin service fetches the markup from
 * GET /_overlay/{path}.html, the site's BYOM overlay (content.overlay in the site config), which
 * answers only for /dbg-de/feeds/ and only with OVERLAY_TOKEN; every other path falls back to DA.
 * Each step is timed; GET /api/import/runs lists the last runs, GET /api/import/sample/{feed}
 * shows the demo item, POST /api/import/instruments feeds the product search (instruments.js),
 * GET /api/import/schedule lists scheduled publishing (../schedule.js), GET /api/import/plans the
 * import plans and POST /api/import/plans/run?plan= runs one now (../plans.js),
 * GET /api/import/audit the audit trail of both brands from the admin log (../audit.js),
 * /api/import/approvals four-eyes publishing (../approvals.js),
 * GET /api/import/indexed?path= says whether the published page is in the
 * query index yet (so the site search finds it) and keeps how long that took after the run.
 * GET /api/import/announcements lists the IR announcements handed back to editors, POST { path }
 * answers with the sign-in that hands one back (take-out.js), POST { path, undo: true } takes it
 * back (order 167b, announcement-plan.js).
 * Since order 167 the overlay also answers for the IR announcement details plan 9600 copied (only
 * docs rows of feed announcement: a handed-back copy is announcement-released, so 404).
 */
import { ApiError, errorBody } from '../api/http.js';
import { verifySession } from '../gate.js';
import {
  FEED_PREFIX, parseCsv, eqsPage, figuresPage,
} from './render.js';
import { sampleEqs, sampleFiguresCsv } from './samples.js';
import { importInstruments, sampleInstrumentsCsv } from './instruments.js';
import { scheduleList } from '../schedule.js';
import {
  planList, runPlanNow,
} from '../plans.js';
import { dropsApi, DROP_ROUTES, dropsByKey } from './drops.js';
import { auditApi } from '../audit.js';
import { approvalsApi } from '../approvals.js';
import { outbound } from '../outbound.js';
import { bearerOk } from '../secrets.js';
import { showcaseFile, SHOWCASE_FILES } from './showcase-download.js';
import { announcementKind } from './announcements.js';
import { releaseAnnouncement, releasedAnnouncements } from './announcement-plan.js';
import { startTakeOut } from './take-out.js';
import { circularKind } from './circulars.js';
import { tradingVolumeKind } from './trading-pages.js';
import { tradingShowcase } from './showcase-trading.js';

export const SCHEMA = `CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, feed TEXT NOT NULL, title TEXT,
  html TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY AUTOINCREMENT, feed TEXT NOT NULL, path TEXT, url TEXT,
  title TEXT, ok INTEGER NOT NULL, steps TEXT NOT NULL, total_ms INTEGER, at TEXT NOT NULL, by TEXT,
  indexed_ms INTEGER);
CREATE TABLE IF NOT EXISTS schedule (path TEXT NOT NULL, at TEXT NOT NULL, status INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0, done_at TEXT, ms INTEGER, PRIMARY KEY (path, at));
CREATE TABLE IF NOT EXISTS archive (id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL,
  last_modified INTEGER NOT NULL, captured_at TEXT NOT NULL, title TEXT, sha TEXT NOT NULL, html TEXT NOT NULL,
  published_at INTEGER, UNIQUE (path, last_modified));
CREATE TABLE IF NOT EXISTS plan_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT NOT NULL, feed TEXT NOT NULL,
  at TEXT NOT NULL, ok INTEGER, ms INTEGER, summary TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS approvals (id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL, note TEXT,
  requested_by TEXT NOT NULL, requested_at TEXT NOT NULL, preview_modified TEXT, status TEXT NOT NULL,
  decided_by TEXT, decided_at TEXT, decision_note TEXT, publish_status INTEGER);
CREATE TABLE IF NOT EXISTS approval_schedule (approval_id INTEGER PRIMARY KEY, publish_at TEXT NOT NULL,
  published_at TEXT, attempts INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS approval_requesters (approval_id INTEGER PRIMARY KEY, sheet_modified TEXT,
  sheet_by TEXT, page_by TEXT, noted TEXT, checked_at TEXT);
CREATE TABLE IF NOT EXISTS status_checks (check_id TEXT NOT NULL, at INTEGER NOT NULL, ok INTEGER NOT NULL, ms INTEGER,
  reason TEXT);
CREATE INDEX IF NOT EXISTS status_checks_check_at ON status_checks (check_id, at);
CREATE TABLE IF NOT EXISTS schedule_seen (path TEXT NOT NULL, at TEXT NOT NULL, sheet_modified TEXT NOT NULL,
  seen_at TEXT NOT NULL, PRIMARY KEY (path, at));`;

const ADMIN = 'https://admin.hlx.page';
const SITE = 'moved-permanently/dbg-com/main';
const LIVE = 'https://main--dbg-com--moved-permanently.aem.live';
const HOST = 'https://deutsche-boerse.goeslive.today';
const FEEDS = ['eqs', 'figures', 'instruments'];

const reply = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-robots-tag': 'noindex, nofollow',
  },
});
const text = (body, status) => new Response(body, { status, headers: { 'cache-control': 'no-store' } });

/** GET /_overlay/{path}.html for the admin service. */
export async function overlay(request, env) {
  const path = new URL(request.url).pathname.slice('/_overlay'.length).replace(/\.html$/, '');
  // the feed pages, and since order 167 the IR announcement details the plan wrote: any other
  // path, and an announcement path without such a row, is the site's own content (404 here)
  const announcement = Boolean(announcementKind(path));
  // order 203: the Eurex circulars the circulars plan wrote (dbg-eurex's overlay)
  const circular = Boolean(circularKind(path));
  // order 209: the daily trading-volume pages the print-report plan wrote (dbg-eurex's overlay)
  const trading = Boolean(tradingVolumeKind(path));
  if ((!path.startsWith(FEED_PREFIX) && !announcement && !circular && !trading) || !env.IMPORTS) return text('Not Found', 404);
  // constant time (order 118)
  if (!env.OVERLAY_TOKEN || !(await bearerOk(request, env.OVERLAY_TOKEN))) {
    return text('Unauthorized', 401);
  }
  const row = await env.IMPORTS.prepare('SELECT html, feed FROM docs WHERE path = ?').bind(path).first();
  if (!row || (announcement && row.feed !== 'announcement') || (circular && row.feed !== 'circular')
    || (trading && row.feed !== 'trading-volumes')) {
    return text('Not Found', 404);
  }
  return new Response(row.html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

const TOKEN_CALLER = 'import token';

/** Who calls: the import token, or the user of a valid sign-in session; null otherwise. */
async function caller(request, env) {
  if (env.IMPORT_TOKEN && await bearerOk(request, env.IMPORT_TOKEN)) {
    return TOKEN_CALLER;
  }
  const cookie = (request.headers.get('cookie') || '').split(';').map((c) => c.trim())
    .find((c) => c.startsWith('dbg_gate='));
  if (!cookie || !env.GATE_COOKIE_KEY) return null;
  const session = await verifySession(cookie.slice('dbg_gate='.length), env.GATE_COOKIE_KEY);
  return session ? (session.user || session.sub || 'signed in') : null;
}

const admin = (env, op, path) => outbound(`${ADMIN}/${op}/${SITE}${path}`, {
  method: 'POST',
  headers: {
    authorization: `token ${env.ADMIN_API_KEY}`,
    'x-content-source-authorization': `Bearer ${env.OVERLAY_TOKEN}`,
  },
});

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The published page answers on aem.live (a few tries: the CDN purge takes a moment). */
async function verify(path, title, delay, tries = 6) {
  const res = await outbound(`${LIVE}${path}`, { headers: { 'cache-control': 'no-cache' } });
  if (res.ok || tries <= 1) return res.status;
  await sleep(delay);
  return verify(path, title, delay, tries - 1);
}

function berlinMonth(now) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' })
    .formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}`;
}

async function render(feed, request, url, now) {
  const body = await request.text();
  if (feed === 'eqs') {
    let item;
    try {
      item = body.trim() ? JSON.parse(body) : sampleEqs(now);
    } catch {
      throw new ApiError(400, 'bad-feed', 'the EQS item is not JSON');
    }
    return { item, page: () => eqsPage(item, now) };
  }
  const month = url.searchParams.get('month') || berlinMonth(now);
  const rows = parseCsv(body.trim() ? body : sampleFiguresCsv(month));
  return { item: rows, page: () => figuresPage(rows, month, now) };
}

async function run(feed, request, env, by) {
  const url = new URL(request.url);
  const now = new Date();
  const started = Date.now();
  const steps = [];
  let mark = started;
  const step = (name, extra = {}) => {
    const t = Date.now();
    steps.push({ step: name, ms: t - mark, ...extra });
    mark = t;
  };
  const parsed = await render(feed, request, url, now);
  step('parse');
  const page = parsed.page();
  step('render');
  await env.IMPORTS.prepare(`INSERT INTO docs (path, feed, title, html, created) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET title = excluded.title, html = excluded.html, created = excluded.created`)
    .bind(page.path, feed, page.title, page.html, now.toISOString()).run();
  step('store');
  let ok = false;
  const preview = await admin(env, 'preview', page.path);
  step('preview', { status: preview.status });
  if (preview.ok) {
    const live = await admin(env, 'live', page.path);
    step('publish', { status: live.status });
    if (live.ok) {
      const status = await verify(page.path, page.title, Number(env.IMPORT_VERIFY_DELAY_MS ?? 400));
      step('verify', { status });
      ok = status === 200;
    }
  }
  const result = {
    ok,
    feed,
    path: page.path,
    url: `${HOST}${page.path}`,
    title: page.title,
    steps,
    totalMs: Date.now() - started,
    by,
    at: now.toISOString(),
  };
  const row = [feed, result.path, result.url, result.title, ok ? 1 : 0, JSON.stringify(steps),
    result.totalMs, result.at, by];
  await env.IMPORTS.prepare(`INSERT INTO runs (feed, path, url, title, ok, steps, total_ms, at, by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...row).run();
  const failed = steps.some((s) => s.status && (s.status < 200 || s.status > 299));
  return reply(result, failed ? 502 : 200);
}

async function runs(env) {
  const { results } = await env.IMPORTS.prepare(`SELECT feed, path, url, title, ok, steps,
    total_ms AS totalMs, at, by, indexed_ms AS indexedMs FROM runs ORDER BY id DESC LIMIT 20`).bind().all();
  const items = results.map((r) => ({ ...r, ok: Boolean(r.ok), steps: JSON.parse(r.steps) }));
  // order 202: a dropped file's size, parts and whether it is kept for a retry
  const keyOf = (item) => item.steps.find((s) => s.step === 'source')?.key;
  const drops = await dropsByKey(env, items.map(keyOf).filter(Boolean));
  items.forEach((item) => {
    const drop = drops[keyOf(item)];
    if (drop) Object.assign(item, { drop });
  });
  return reply({ items });
}

/** Whether the query index lists the last published run of `path`, and how long after the run. */
async function indexed(url, env) {
  const path = url.searchParams.get('path');
  if (!path) return reply(errorBody('bad-request', 'path is required'), 400);
  const last = await env.IMPORTS.prepare(`SELECT id, at, total_ms, indexed_ms FROM runs
    WHERE path = ? AND ok = 1 ORDER BY id DESC LIMIT 1`).bind(path).first();
  if (!last) return reply(errorBody('not-found', `no published import at ${path}`), 404);
  let ms = last.indexed_ms;
  if (ms === null || ms === undefined) {
    const resp = await outbound(`${LIVE}/query-index.json?limit=10000`, {
      headers: { 'cache-control': 'no-cache' },
      cf: { cacheTtlByStatus: { '200-299': 0, '300-599': 0 }, cacheEverything: true },
    });
    const { data = [] } = resp.ok ? await resp.json() : {};
    if (data.some((row) => row.path === path)) {
      ms = Date.now() - (Date.parse(last.at) + (last.total_ms || 0));
      await env.IMPORTS.prepare('UPDATE runs SET indexed_ms = ? WHERE id = ?').bind(ms, last.id).run();
    } else ms = null;
  }
  return reply({ path, indexed: ms !== null, indexedAfterMs: ms });
}

/** /api/import/* */
export async function importApi(request, env) {
  const { pathname } = new URL(request.url);
  const [, , , what, feed] = pathname.split('/');
  try {
    // order 162: the showcase's files for the file drop, built from public data
    if (what === 'sample' && SHOWCASE_FILES.includes(feed) && request.method === 'GET') return showcaseFile(feed);
    // order 209: the Eurex "Trading Quantities" report (plan 9620), from the futures figures read
    if (what === 'sample' && feed === 'eurex-trading-report' && request.method === 'GET') return await tradingShowcase(env);
    if (what === 'sample' && FEEDS.includes(feed) && request.method === 'GET') {
      const now = new Date();
      if (feed === 'eqs') {
        return reply({ feed, contentType: 'application/json', body: JSON.stringify(sampleEqs(now), null, 2) });
      }
      const csv = feed === 'figures' ? sampleFiguresCsv(berlinMonth(now)) : sampleInstrumentsCsv(now);
      return reply({ feed, contentType: 'text/csv', body: csv });
    }
    const known = ['runs', 'indexed', 'schedule', 'plans', 'audit', 'approvals', 'drop', 'drops', 'announcements'].includes(what)
      || FEEDS.includes(what);
    const sub = (what === 'plans' && feed === 'run') || (what === 'approvals' && feed === 'decide');
    // order 202: the drop's part-wise route and the retry (drops.js)
    const dropSub = what === 'drop' && DROP_ROUTES.includes(feed);
    if (!known || (feed !== undefined && !sub && !dropSub)) return reply(errorBody('not-found', `no import at ${pathname}`), 404);
    const by = await caller(request, env);
    if (!by) return reply(errorBody('unauthorized', 'sign in or send the import token'), 401);
    if (!env.IMPORTS || !env.ADMIN_API_KEY || !env.OVERLAY_TOKEN) {
      return reply(errorBody('unavailable', 'the import is not set up'), 503);
    }
    if (what === 'approvals') {
      const result = await approvalsApi(request, env, by, feed);
      return reply(result.body, result.status);
    }
    if (what === 'announcements') {
      // order 167b: a copied IR announcement handed back to editors (or taken back)
      if (request.method === 'GET') return reply({ released: await releasedAnnouncements(env) });
      if (request.method !== 'POST') return reply(errorBody('method-not-allowed', 'GET or POST'), 405);
      const body = await request.json().catch(() => ({}));
      if (body.undo === true) {
        return reply(await releaseAnnouncement(env, body.path, by, { undo: true }));
      }
      if (by === TOKEN_CALLER) throw new ApiError(403, 'forbidden', 'the document is created in an editor\'s name: sign in to the import center to take a page out');
      const start = await startTakeOut(request, env, body.path, by);
      const resp = reply(start.body);
      resp.headers.append('set-cookie', start.stateCookie);
      return resp;
    }
    if (what === 'drop' || what === 'drops') {
      // order 161: a dropped file, routed by the plan number in its name; order 202: stored in R2
      // and read from there, one request up to 100 MB or part-wise, kept for a retry when it failed
      const result = await dropsApi(request, env, by, what, feed);
      return reply(result.body, result.status);
    }
    if (sub) {
      if (request.method !== 'POST') return reply(errorBody('method-not-allowed', 'only POST'), 405);
      const result = await runPlanNow(env, new URL(request.url).searchParams.get('plan') || '', by);
      return reply(result, result.ok ? 200 : 502);
    }
    if (['runs', 'indexed', 'schedule', 'plans', 'audit'].includes(what)) {
      if (request.method !== 'GET') return reply(errorBody('method-not-allowed', 'only GET'), 405);
      if (what === 'schedule') return reply(await scheduleList(env));
      if (what === 'plans') return reply(await planList(env));
      if (what === 'audit') return reply(await auditApi(new URL(request.url), env));
      return what === 'runs' ? runs(env) : await indexed(new URL(request.url), env);
    }
    if (request.method !== 'POST') return reply(errorBody('method-not-allowed', 'only POST'), 405);
    if (what === 'instruments') {
      const result = await importInstruments(request, env, by);
      return reply(result, result.ok ? 200 : 502);
    }
    return await run(what, request, env, by);
  } catch (e) {
    if (e instanceof ApiError) return reply(errorBody(e.code, e.message), e.status);
    // eslint-disable-next-line no-console
    console.error('import', pathname, e);
    return reply(errorBody('internal', 'internal error'), 500);
  }
}
