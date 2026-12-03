/* order 190: a refresh (the copy's unchanged text published again with the IR sign-up teaser) is
   no change: /api/changes and .atom leave it out (it came back as a publish of type announcement,
   and about 1,000 of them would have pushed real new announcements and pages out of the 200),
   and the plan refreshes only while the change log's last full read leaves room under its 10-page
   cap (the refreshes add about 3 to 4 log entries each within one 24 h window). Invented paths. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { withoutRefreshes, REFRESH_WINDOW_MS } from '../tools/workers/dbg-edge/src/changes.js';
import { logRoom, MAX_LOG_PAGES } from '../tools/workers/dbg-edge/src/changes-copy.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { writeAnnouncements, announcementStatus, ANNOUNCEMENT_TEXT_VERSION } from '../tools/workers/dbg-edge/src/import/announcement-plan.js';
import { announcementPlanVerdict } from '../tools/smoke/checks.mjs';

const AD = '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen';
const e = (path, at, action = 'publish') => ({
  brand: 'dbg', action, path, url: `https://deutsche-boerse.goeslive.today${path}`, lang: 'de', at,
});

test('withoutRefreshes: a publish of a path the plan refreshed within REFRESH_WINDOW_MS of it is left out; its first copy, a later publish, an unpublish and other paths stay', () => {
  assert.equal(REFRESH_WINDOW_MS, 10 * 60000);
  const refreshes = [{ path: `${AD}/t-1`, at: '2026-12-03T20:26:25.000Z' }];
  const items = [
    e(`${AD}/t-1`, '2026-12-03T20:28:58.000Z'), // the refresh
    e(`${AD}/t-1`, '2026-12-03T18:44:08.000Z'), // its first copy
    e(`${AD}/t-1`, '2026-12-03T21:30:00.000Z'), // a later publish (an editor, a new page version)
    e(`${AD}/t-1`, '2026-12-03T20:27:00.000Z', 'unpublish'),
    e(`${AD}/t-2`, '2026-12-03T20:28:00.000Z'), // a real new announcement
    e('/dbg-de/media/x', '2026-12-03T20:27:30.000Z'),
  ];
  assert.deepEqual(withoutRefreshes(items, refreshes).map((i) => `${i.path.split('/').pop()} ${i.at.slice(11, 16)} ${i.action}`), [
    't-1 18:44 publish', 't-1 21:30 publish', 't-1 20:27 unpublish', 't-2 20:28 publish', 'x 20:27 publish',
  ]);
  assert.equal(withoutRefreshes(items, []).length, items.length);
});

test('logRoom: room while the site\'s last full log read needed fewer than MAX_LOG_PAGES - 2 pages and was not cut; no copy yet: room', () => {
  assert.equal(MAX_LOG_PAGES, 10);
  const copy = (pages, cut = false) => ({ fullLog: { pages: Array.from({ length: pages }, () => ({ entries: 1000 })), cut } });
  assert.deepEqual(logRoom(copy(4)), { pages: 4, room: true });
  assert.deepEqual(logRoom(copy(7)), { pages: 7, room: true });
  assert.deepEqual(logRoom(copy(8)), { pages: 8, room: false });
  assert.deepEqual(logRoom(copy(3, true)), { pages: 3, room: false });
  assert.deepEqual(logRoom(null), { pages: null, room: true });
});

/** an IMPORTS D1 on node:sqlite with the import schema */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => st(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), sql: db };
}
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const store = () => {
  const m = new Map();
  return { match: async (id) => m.get(String(id))?.clone(), put: async (id, res) => { m.set(String(id), res.clone()); } };
};

test('GET /api/changes (type announcement and all) and .atom leave a refresh out; the default view is pages only, as before', async () => {
  const IMPORTS = d1();
  globalThis.fetch = async () => new Response('', { status: 404 });
  const now = Date.now();
  const iso = (ms) => new Date(now - ms).toISOString();
  const items = [
    e(`${AD}/t-1`, iso(60000)), e(`${AD}/t-2`, iso(90000)), e('/dbg-de/media/x', iso(120000)), e(`${AD}/t-1`, iso(5 * 3600000)),
  ];
  const copy = (list) => ({
    fromMs: now - 25 * 3600000, readAt: now - 10000, fullAt: now - 60000, truncated: false, items: list,
  });
  IMPORTS.sql.exec('CREATE TABLE IF NOT EXISTS changes_copy (site TEXT PRIMARY KEY, body TEXT NOT NULL)');
  IMPORTS.sql.prepare('INSERT INTO changes_copy (site, body) VALUES (?, ?), (?, ?)').run('dbg-com', JSON.stringify(copy(items)), 'dbg-eurex', JSON.stringify(copy([])));
  const env = {
    ORIGINS, LOG_KEY_COM: 'k1', LOG_KEY_EUREX: 'k2', IMPORTS, CHANGES_CACHE: store(),
  };
  const ctx = { waitUntil: () => {} };
  const get = async (q) => (await (await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/changes${q}`), env, ctx)).json());
  // before the plan's table exists: everything, as before
  assert.equal((await get('?type=all')).items.length, 4);
  IMPORTS.sql.exec(`CREATE TABLE IF NOT EXISTS announcement_pages (path TEXT PRIMARY KEY, url TEXT, source TEXT, lang TEXT,
    state TEXT, tries INTEGER, status INTEGER, error TEXT, at TEXT, version INTEGER, origin TEXT, refreshed TEXT)`);
  IMPORTS.sql.prepare('INSERT INTO announcement_pages (path, state, version, refreshed) VALUES (?, ?, ?, ?)').run(`${AD}/t-1`, 'copied', 3, iso(150000));
  const ann = await get('?type=announcement');
  assert.deepEqual(ann.items.map((i) => [i.path.split('/').pop(), i.at]), [['t-2', iso(90000)], ['t-1', iso(5 * 3600000)]], 'the refresh out, the first copy and the real new one in');
  assert.deepEqual((await get('?type=all')).items.map((i) => i.path.split('/').pop()), ['t-2', 'x', 't-1']);
  assert.deepEqual((await get('')).items.map((i) => i.path.split('/').pop()), ['x']);
  const atom = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/changes.atom?type=announcement'), env, ctx)).text();
  assert.equal((atom.match(/<entry>/g) || []).length, 2);
});

test('the plan refreshes only with room in the change log: at 8 of 10 pages none this run, the status and the readiness line say why; with room it goes on', async () => {
  const IMPORTS = d1();
  const env = { IMPORTS, ADMIN_API_KEY: 'k' };
  let now = 0;
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    now += 300;
    if (new URL(url).host === 'main--dbg-com--moved-permanently.aem.page') return new Response('', { status: 404 });
    return new Response('{}');
  };
  const w = { fetcher, clock: () => now, sleep: async (ms) => { now += ms; } };
  const page = (n) => `${AD}/testdaten-${n}`;
  // the plan's first run makes its tables
  await writeAnnouncements(env, {
    rows: [], plan: { plan: 'IR', number: 9600 }, step: () => {}, ...w,
  });
  [1, 2].forEach((n) => {
    IMPORTS.sql.prepare(`INSERT INTO announcement_pages (path, url, source, lang, state, tries, status, error, at, version)
      VALUES (?, ?, 'dbg-ad-hoc', 'de', 'copied', 0, 200, NULL, '2026-12-03T05:00:00Z', ?)`).run(page(n), `https://www.deutsche-boerse.com${page(n)}`, ANNOUNCEMENT_TEXT_VERSION);
    IMPORTS.sql.prepare("INSERT INTO docs (path, feed, title, html, created) VALUES (?, 'announcement', 'T', '<html><body><main>\n<div>a</div>\n</main></body></html>', '2026-12-03T05:00:00Z')").run(page(n));
  });
  // the table the cron keeps (changes-copy.js); the plan's table is made by its first run
  IMPORTS.sql.exec('CREATE TABLE IF NOT EXISTS changes_copy (site TEXT PRIMARY KEY, body TEXT NOT NULL)');
  const log = (pages) => IMPORTS.sql.prepare('INSERT INTO changes_copy (site, body) VALUES (?, ?) ON CONFLICT(site) DO UPDATE SET body = excluded.body')
    .run('dbg-com', JSON.stringify({ fullLog: { pages: Array.from({ length: pages }, () => ({ entries: 1000 })), cut: false } }));
  log(8);
  const plan = { plan: 'IR', number: 9600, refresh: 'all' };
  const r = await writeAnnouncements(env, {
    rows: [], plan, step: () => {}, ...w,
  });
  assert.equal(calls.filter((c) => c.startsWith('https://admin.hlx.page/')).length, 0, 'nothing previewed or published');
  assert.deepEqual(r.summary.refresh, {
    total: 2, refreshed: 0, failed: 0, left: 2, cap: null, waiting: { logPages: 8, maxPages: 10 },
  });
  assert.deepEqual((await announcementStatus(env)).refresh, r.summary.refresh);
  const v = announcementPlanVerdict({
    at: new Date().toISOString(), ok: true, total: 999, copied: 998, exists: 1, released: 0, failed: 0, left: 0, refresh: r.summary.refresh,
  });
  assert.equal(v.status, 'WARN');
  assert.match(v.detail, /sign-up teaser: 0 of 2 copies refreshed, 2 left, waiting for room in the change log \(8 of 10 pages\)/);
  log(5);
  const r2 = await writeAnnouncements(env, {
    rows: [], plan, step: () => {}, ...w,
  });
  assert.deepEqual([r2.summary.refresh.refreshed, r2.summary.refresh.left, r2.summary.refresh.waiting], [2, 0, undefined]);
});
