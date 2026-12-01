/* order 83 part 2: a scheduled publish goes through the four-eyes approval */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { signSession } from '../tools/workers/dbg-edge/src/gate.js';
import { withSources } from '../tools/workers/dbg-edge/src/audit.js';
import { provenanceLabel as originLabel } from '../blocks/audit-trail/audit-core.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.all())), sql: db };
}

const KEY = 'gate-cookie-key';
const SHEET = 'https://main--dbg-com--moved-permanently.aem.page/schedule.json';
const env = () => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ADMIN_API_KEY: 'admin-key',
  LOG_KEY_COM: 'log-key-com',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  GATE_COOKIE_KEY: KEY,
  APPROVERS: 'approver@example.com, lead@example.com',
});

/**
 * sheet rows, the page's preview time (changeable) and the publish answer; since order 92 the
 * admin log names editor@example.com as whoever previewed the sheet and the pages
 */
function withAdmin({ rows = [], preview = 'Mon, 04 Jan 2027 20:00:00 GMT', live = 200 } = {}) {
  const calls = [];
  const state = { preview };
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const method = init.method || 'GET';
    calls.push({ url, method, headers: new Headers(init.headers || {}) });
    if (url === SHEET) return Response.json({ total: rows.length, data: rows });
    if (url.startsWith('https://admin.hlx.page/log/moved-permanently/dbg-com/main')) {
      const paths = ['/schedule.json', ...rows.map((r) => r.path)];
      return Response.json({
        entries: paths.map((path) => ({
          timestamp: Date.parse(state.preview) - 2000, method: 'POST', route: 'preview', path, user: 'editor@example.com', status: 200,
        })),
      });
    }
    if (url.startsWith('https://admin.hlx.page/status/moved-permanently/dbg-com/main/')) {
      return Response.json({ preview: { status: 200, lastModified: state.preview }, live: { status: 200 } });
    }
    if (url.startsWith('https://admin.hlx.page/live/moved-permanently/dbg-com/main/') && method === 'POST') return new Response('{}', { status: live });
    return new Response('', { status: 404 });
  };
  return { calls, state, publishes: () => calls.filter((c) => c.method === 'POST' && c.url.includes('/live/')) };
}

const session = async (user) => `dbg_gate=${await signSession({ user, exp: Math.floor(Date.now() / 1000) + 3600 }, KEY)}`;
const call = async (e, path, { method = 'GET', user = null, body } = {}) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, {
  method,
  headers: { ...(user ? { cookie: await session(user) } : { authorization: 'Bearer import-token' }), ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}), e);
const cron = async (e, at) => {
  const waits = [];
  await worker.scheduled({ scheduledTime: Date.parse(at), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
};
const approvals = async (e) => (await (await call(e, '/api/import/approvals')).json()).items;
const PAGE = '/dbg-de/demo/geplante-veroeffentlichung';
// the requests name a time in the future of the test's clock (Date.now), the cron runs at chosen times
const FUTURE = new Date(Date.now() + 2 * 3600000);
const fmt = (d) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(d).replace(',', '');
const AT = fmt(FUTURE); // "YYYY-MM-DD HH:MM", Frankfurt time
const atIso = new Date(Math.floor(FUTURE.getTime() / 60000) * 60000).toISOString();
const before = new Date(Date.parse(atIso) - 60000).toISOString();
const after = new Date(Date.parse(atIso) + 30000).toISOString();

test('a sheet row becomes a pending request for its time (the requester from the admin log); nothing is published without approval', async () => {
  const e = env();
  const a = withAdmin({ rows: [{ path: PAGE, 'publish at': AT, 'requested by': 'editor@example.com' }, { path: '/dbg-en/demo/x', 'publish at': AT }] });
  await cron(e, before);
  await cron(e, before);
  const items = await approvals(e);
  assert.equal(items.length, 2, 'one request per row, not one per run');
  const mine = items.find((i) => i.path === PAGE);
  assert.deepEqual([mine.status, mine.requestedBy, mine.publishAt], ['pending', 'editor@example.com', atIso]);
  // since order 92: whoever previewed the sheet, also for a row without "requested by" (order 83:
  // the column, else "Zeitplan-Sheet"); the column is kept as a note
  assert.equal(items.find((i) => i.path === '/dbg-en/demo/x').requestedBy, 'editor@example.com');
  assert.equal(mine.requesterNote, 'editor@example.com');
  assert.equal(items.find((i) => i.path === '/dbg-en/demo/x').requesterNote, null);
  await cron(e, after);
  assert.equal(a.publishes().length, 0, 'not approved: not published at its time');
});

test('approved before its time: scheduled, then published once at the time with the site key, the version that was asked for', async () => {
  const e = env();
  const a = withAdmin({ rows: [{ path: PAGE, 'publish at': AT, 'requested by': 'editor@example.com' }] });
  await cron(e, before);
  const [req] = await approvals(e);
  const ok = await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'lead@example.com', body: { id: req.id, decision: 'approve' } });
  assert.equal(ok.status, 200);
  const { item } = await ok.json();
  assert.equal(item.status, 'scheduled');
  assert.equal(item.publishAt, atIso);
  assert.equal(a.publishes().length, 0, 'not before its time');
  await cron(e, before);
  assert.equal(a.publishes().length, 0);
  await cron(e, after);
  assert.equal(a.publishes().length, 1);
  assert.equal(a.publishes()[0].url, `https://admin.hlx.page/live/moved-permanently/dbg-com/main${PAGE}`);
  assert.equal(a.publishes()[0].headers.get('authorization'), 'token admin-key');
  const [done] = await approvals(e);
  assert.deepEqual([done.status, done.publishStatus, typeof done.publishedAt], ['approved', 200, 'string']);
  await cron(e, new Date(Date.parse(after) + 60000).toISOString());
  assert.equal(a.publishes().length, 1, 'published once');
});

test('the page was previewed again after the request: not published at the time (stale)', async () => {
  const e = env();
  const a = withAdmin({ rows: [{ path: PAGE, 'publish at': AT, 'requested by': 'editor@example.com' }] });
  await cron(e, before);
  const [req] = await approvals(e);
  await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'lead@example.com', body: { id: req.id, decision: 'approve' } });
  a.state.preview = 'Tue, 05 Jan 2027 08:00:00 GMT';
  await cron(e, after);
  assert.equal(a.publishes().length, 0);
  assert.equal((await approvals(e))[0].status, 'stale');
});

test('four eyes: the person who asked cannot approve; a rejected request is never published', async () => {
  const e = env();
  const a = withAdmin();
  const asked = await call(e, '/api/import/approvals', { method: 'POST', user: 'lead@example.com', body: { path: PAGE, at: AT } });
  assert.equal(asked.status, 201);
  const { item } = await asked.json();
  assert.deepEqual([item.status, item.publishAt], ['pending', atIso]);
  const own = await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'lead@example.com', body: { id: item.id, decision: 'approve' } });
  assert.equal(own.status, 403);
  await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'approver@example.com', body: { id: item.id, decision: 'reject' } });
  await cron(e, after);
  assert.equal(a.publishes().length, 0);
  assert.equal((await approvals(e))[0].status, 'rejected');
});

test('a request for a time already past is refused; a late approval publishes at once', async () => {
  const e = env();
  const a = withAdmin();
  const past = await call(e, '/api/import/approvals', { method: 'POST', user: 'editor@example.com', body: { path: PAGE, at: '2020-01-01 10:00' } });
  assert.equal(past.status, 400);
  assert.equal((await past.json()).error, 'bad-time');
  const soon = new Date(Date.now() + 120000);
  const asked = await call(e, '/api/import/approvals', { method: 'POST', user: 'editor@example.com', body: { path: PAGE, at: soon.toISOString() } });
  const { item } = await asked.json();
  // its time passes before anyone approves; approving then publishes right away
  e.IMPORTS.sql.prepare('UPDATE approval_schedule SET publish_at = ? WHERE approval_id = ?').run(new Date(Date.now() - 60000).toISOString(), item.id);
  const ok = await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'lead@example.com', body: { id: item.id, decision: 'approve' } });
  assert.equal((await ok.json()).item.status, 'approved');
  assert.equal(a.publishes().length, 1);
});

test('the change log names both origins of a scheduled, approved publish', () => {
  const publishedAt = '2027-01-05T09:00:05.000Z';
  const [item] = withSources([{
    site: 'dbg-com', action: 'publish', path: PAGE, at: '2027-01-05T09:00:07.000Z', user: 'helix@adobe.com',
  }], {
    approvals: [{
      path: PAGE, requested_by: 'editor@example.com', decided_by: 'lead@example.com', decided_at: '2027-01-04T15:00:00.000Z', publish_at: '2027-01-05T09:00:00.000Z', published_at: publishedAt,
    }],
  });
  assert.deepEqual([item.via, item.requestedBy, item.approvedBy, item.scheduledAt], ['scheduled-four-eyes', 'editor@example.com', 'lead@example.com', '2027-01-05T09:00:00.000Z']);
  assert.equal(originLabel(item, 'de'), 'Zeitplan, Freigabe: angefragt von editor@example.com, freigegeben von lead@example.com');
  assert.equal(originLabel(item, 'en'), 'Schedule, approval: requested by editor@example.com, approved by lead@example.com');
});

test('GET /api/import/schedule: each row with the state of its approval', async () => {
  const e = env();
  withAdmin({ rows: [{ path: PAGE, 'publish at': AT, 'requested by': 'editor@example.com' }, { path: '/dbg-de/alt', 'publish at': '2020-01-01 10:00' }] });
  await cron(e, before);
  const read = async () => (await (await call(e, '/api/import/schedule')).json()).items.map((i) => [i.path, i.state]);
  assert.deepEqual(await read(), [[PAGE, 'awaiting-approval'], ['/dbg-de/alt', 'missed']]);
  const [req] = await approvals(e);
  await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'lead@example.com', body: { id: req.id, decision: 'approve' } });
  assert.deepEqual((await read())[0], [PAGE, 'scheduled']);
  await cron(e, after);
  assert.deepEqual((await read())[0], [PAGE, 'published']);
});

test('an approved scheduled publish that fails is tried again on the next runs, at most five times', async () => {
  const e = env();
  const a = withAdmin({ rows: [{ path: PAGE, 'publish at': AT, 'requested by': 'editor@example.com' }], live: 403 });
  await cron(e, before);
  const [req] = await approvals(e);
  await call(e, '/api/import/approvals/decide', { method: 'POST', user: 'lead@example.com', body: { id: req.id, decision: 'approve' } });
  const runs = [0, 1, 2, 3, 4, 5, 6].map((m) => new Date(Date.parse(after) + m * 60000).toISOString());
  await runs.reduce((p, at) => p.then(() => cron(e, at)), Promise.resolve());
  assert.equal(a.publishes().length, 5);
  assert.deepEqual([(await approvals(e))[0].status, (await approvals(e))[0].publishStatus], ['failed', 403]);
});
