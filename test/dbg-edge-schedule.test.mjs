import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { scheduleRows } from '../tools/workers/dbg-edge/src/schedule.js';

// Cloudflare D1 on node:sqlite, as in the import tests.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.all())), sql: db };
}

const SHEET = 'https://main--dbg-com--moved-permanently.aem.page/schedule.json';
const env = (extra = {}) => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ADMIN_API_KEY: 'admin-key',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  ...extra,
});

/** The schedule sheet answers `rows`; admin calls answer `admin`. */
function withFetch(rows, admin = 200) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, method: init.method || 'GET', headers: new Headers(init.headers || {}), init });
    if (url === SHEET) return Response.json({ total: rows.length, data: rows });
    if (url.startsWith('https://admin.hlx.page/')) return new Response('{}', { status: admin });
    return new Response('unexpected', { status: 500 });
  };
  return calls;
}

const cron = async (e, at) => {
  const waits = [];
  await worker.scheduled({ scheduledTime: Date.parse(at), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
};

test('scheduleRows: path and Frankfurt time per row, any header spelling; bad rows are reported, not dropped silently', () => {
  const rows = scheduleRows({
    data: [
      { Path: '/dbg-de/media/neu', 'Publish at': '2026-12-09 10:00' },
      { path: 'dbg-de/ohne-slash', publishAt: '2026-12-09 10:00' },
      { path: '/dbg-de/x', 'publish at': '9.12.2026' },
      { path: '/dbg-de/iso', 'publish at': '2026-12-09T09:30:00Z' },
      { path: '', 'publish at': '' },
    ],
  });
  assert.deepEqual(rows[0], { path: '/dbg-de/media/neu', at: '2026-12-09T09:00:00.000Z', error: null });
  assert.match(rows[1].error, /path/);
  assert.match(rows[2].error, /time/);
  assert.equal(rows[3].at, '2026-12-09T09:30:00.000Z');
  assert.equal(rows.length, 4, 'empty rows are ignored');
});

test('the cron publishes due pages once, with the site key, and leaves future ones', async () => {
  const e = env();
  const calls = withFetch([
    { path: '/dbg-de/media/due', 'publish at': '2026-12-09 10:00' },
    { path: '/dbg-de/media/later', 'publish at': '2026-12-09 12:00' },
  ]);
  await cron(e, '2026-12-09T09:00:30Z');
  const admin = calls.filter((c) => c.url.startsWith('https://admin.hlx.page/'));
  assert.deepEqual(admin.map((c) => `${c.method} ${c.url}`), ['POST https://admin.hlx.page/live/moved-permanently/dbg-com/main/dbg-de/media/due']);
  assert.equal(admin[0].headers.get('authorization'), 'token admin-key');
  assert.equal(calls.find((c) => c.url === SHEET).init.cf.cacheTtlByStatus['200-299'], 0, 'the sheet is read uncached');
  calls.length = 0;
  await cron(e, '2026-12-09T09:01:30Z');
  assert.equal(calls.filter((c) => c.url.startsWith('https://admin.hlx.page/')).length, 0, 'published once');
});

test('a failed publish is tried again on the next runs, at most five times', async () => {
  const e = env();
  const calls = withFetch([{ path: '/dbg-de/media/due', 'publish at': '2026-12-09 10:00' }], 403);
  const minutes = [0, 1, 2, 3, 4, 5, 6].map((m) => `2026-12-09T09:0${m}:30Z`);
  await minutes.reduce((p, at) => p.then(() => cron(e, at)), Promise.resolve());
  assert.equal(calls.filter((c) => c.url.startsWith('https://admin.hlx.page/')).length, 5);
});

test('GET /api/import/schedule: the sheet with each row\'s state; signed in only', async () => {
  const e = env();
  withFetch([
    { path: '/dbg-de/media/due', 'publish at': '2026-12-09 10:00' },
    { path: '/dbg-de/media/later', 'publish at': '2026-12-09 12:00' },
    { path: 'kaputt', 'publish at': 'morgen' },
  ]);
  await cron(e, '2026-12-09T09:00:30Z');
  const get = (headers) => worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/schedule', { headers }), e);
  assert.equal((await get({})).status, 401);
  const res = await get({ authorization: 'Bearer import-token' });
  assert.equal(res.status, 200);
  const { items, sheet } = await res.json();
  assert.equal(sheet, SHEET);
  assert.deepEqual(items.map((i) => [i.path, i.state]), [
    ['/dbg-de/media/due', 'published'],
    ['/dbg-de/media/later', 'planned'],
    ['kaputt', 'invalid'],
  ]);
  assert.equal(items[0].status, 200);
  assert.equal(typeof items[0].doneAt, 'string');
  assert.match(items[2].error, /path/);
});
