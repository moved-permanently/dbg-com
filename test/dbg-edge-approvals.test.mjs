import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { signSession } from '../tools/workers/dbg-edge/src/gate.js';
import { approvalPath } from '../tools/workers/dbg-edge/src/approvals.js';

// Cloudflare D1 on node:sqlite, as in the import tests.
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
const env = (extra = {}) => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ADMIN_API_KEY: 'admin-key',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  GATE_COOKIE_KEY: KEY,
  APPROVERS: 'approver@example.com, Lead@Example.com',
  ...extra,
});

/** Admin status answers `preview` (lastModified or null for no preview); publish answers `live`. */
function withAdmin({ preview = 'Mon, 30 Nov 2026 20:00:00 GMT', live = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const method = init.method || 'GET';
    calls.push({ url, method, headers: new Headers(init.headers || {}) });
    if (url.startsWith('https://admin.hlx.page/status/moved-permanently/dbg-com/main/')) {
      const current = typeof preview === 'function' ? preview() : preview;
      if (!current) return Response.json({ preview: { status: 404 } });
      return Response.json({ preview: { status: 200, lastModified: current }, live: { status: 200 } });
    }
    if (url.startsWith('https://admin.hlx.page/live/moved-permanently/dbg-com/main/') && method === 'POST') {
      return new Response('{}', { status: live });
    }
    return new Response('unexpected', { status: 500 });
  };
  return calls;
}

const session = async (user) => `dbg_gate=${await signSession({ user, exp: Math.floor(Date.now() / 1000) + 3600 }, KEY)}`;
const token = { authorization: 'Bearer import-token' };
const call = (e, path, { method = 'GET', headers = token, body } = {}) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, {
  method,
  headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}), e);

test('approvalPath: group pages only, no traversal, no status, library or draft pages', () => {
  assert.equal(approvalPath('/dbg-de/media'), '/dbg-de/media');
  assert.equal(approvalPath(' /dbg-en/about-us/ '), '/dbg-en/about-us');
  assert.equal(approvalPath('/dbg-de'), '/dbg-de');
  assert.equal(approvalPath('https://deutsche-boerse.goeslive.today/dbg-de/media?x=1'), '/dbg-de/media');
  assert.equal(approvalPath('/dbg-de/../library/blocks'), null);
  assert.equal(approvalPath('/migration-status'), null);
  assert.equal(approvalPath('/library/blocks/cards'), null);
  assert.equal(approvalPath('/drafts/test'), null);
  assert.equal(approvalPath('/ex-en/markets'), null);
  assert.equal(approvalPath(''), null);
});

test('a request needs a sign-in or the token', async () => {
  withAdmin();
  const resp = await call(env(), '/api/import/approvals', { headers: {} });
  assert.equal(resp.status, 401);
});

test('request: a previewed page becomes a pending approval with the preview time it was asked for', async () => {
  const calls = withAdmin();
  const e = env();
  const resp = await call(e, '/api/import/approvals', {
    method: 'POST', headers: { cookie: await session('editor@example.com') }, body: { path: '/dbg-de/media', note: 'Neue Pressemitteilung' },
  });
  assert.equal(resp.status, 201);
  const { item } = await resp.json();
  assert.equal(item.path, '/dbg-de/media');
  assert.equal(item.url, 'https://deutsche-boerse.goeslive.today/dbg-de/media');
  assert.equal(item.status, 'pending');
  assert.equal(item.requestedBy, 'editor@example.com');
  assert.equal(item.note, 'Neue Pressemitteilung');
  assert.equal(item.previewModified, '2026-11-30T20:00:00.000Z');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0, 'asking publishes nothing');
  assert.equal(calls[0].headers.get('authorization'), 'token admin-key');
});

test('request: refused for a page without preview, a bad path, or a second pending request', async () => {
  const e = env();
  withAdmin({ preview: null });
  const none = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/neu' } });
  assert.equal(none.status, 404);
  assert.equal((await none.json()).error, 'not-previewed');
  withAdmin();
  const bad = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/library/blocks/cards' } });
  assert.equal(bad.status, 400);
  const first = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media' } });
  assert.equal(first.status, 201);
  const second = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media' } });
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error, 'pending');
});

test('request: a pending request for a page previewed again since turns stale and the new one is taken', async () => {
  let preview = 'Mon, 30 Nov 2026 20:00:00 GMT';
  withAdmin({ preview: () => preview });
  const e = env();
  const first = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  const old = (await first.json()).item;
  preview = 'Mon, 30 Nov 2026 20:05:00 GMT';
  const again = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  assert.equal(again.status, 201);
  const fresh = (await again.json()).item;
  assert.equal(fresh.status, 'pending');
  assert.equal(fresh.previewModified, '2026-11-30T20:05:00.000Z');
  const list = await (await call(e, '/api/import/approvals')).json();
  const before = list.items.find((i) => i.id === old.id);
  assert.equal(before.status, 'stale');
  assert.equal(before.decidedBy, 'system');
  assert.match(before.decisionNote, /previewed again/);
});

test('request with the token: a demo editor may be named, otherwise it is the token', async () => {
  withAdmin();
  const e = env();
  const named = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  assert.equal((await named.json()).item.requestedBy, 'redaktion@example.com');
  const plain = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/investor-relations' } });
  assert.equal((await plain.json()).item.requestedBy, 'import token');
  const signedIn = await call(e, '/api/import/approvals', {
    method: 'POST', headers: { cookie: await session('editor@example.com') }, body: { path: '/dbg-de/group-careers', requestedBy: 'someone@else.com' },
  });
  assert.equal((await signedIn.json()).item.requestedBy, 'editor@example.com', 'a signed-in user is always themselves');
});

test('approve: a second person on the list publishes the page as it was asked for', async () => {
  const calls = withAdmin();
  const e = env();
  const asked = await call(e, '/api/import/approvals', {
    method: 'POST', headers: { cookie: await session('editor@example.com') }, body: { path: '/dbg-de/media' },
  });
  const { id } = (await asked.json()).item;
  const resp = await call(e, '/api/import/approvals/decide', {
    method: 'POST', headers: { cookie: await session('lead@example.com') }, body: { id, decision: 'approve', note: 'ok' },
  });
  assert.equal(resp.status, 200);
  const { item } = await resp.json();
  assert.equal(item.status, 'approved');
  assert.equal(item.decidedBy, 'lead@example.com');
  assert.equal(item.decisionNote, 'ok');
  assert.equal(item.publishStatus, 200);
  assert.ok(item.decidedAt);
  const publish = calls.find((c) => c.method === 'POST');
  assert.equal(publish.url, 'https://admin.hlx.page/live/moved-permanently/dbg-com/main/dbg-de/media');
  assert.equal(publish.headers.get('authorization'), 'token admin-key');
});

test('four eyes: the requester cannot approve their own request, even when on the list', async () => {
  const calls = withAdmin();
  const e = env();
  const asked = await call(e, '/api/import/approvals', {
    method: 'POST', headers: { cookie: await session('approver@example.com') }, body: { path: '/dbg-de/media' },
  });
  const { id } = (await asked.json()).item;
  const resp = await call(e, '/api/import/approvals/decide', {
    method: 'POST', headers: { cookie: await session('Approver@Example.com') }, body: { id, decision: 'approve' },
  });
  assert.equal(resp.status, 403);
  assert.equal((await resp.json()).error, 'four-eyes');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
});

test('decide: only people on the list, never the token', async () => {
  withAdmin();
  const e = env();
  const asked = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  const { id } = (await asked.json()).item;
  const byToken = await call(e, '/api/import/approvals/decide', { method: 'POST', body: { id, decision: 'approve' } });
  assert.equal(byToken.status, 403);
  assert.equal((await byToken.json()).error, 'person-required');
  const outsider = await call(e, '/api/import/approvals/decide', {
    method: 'POST', headers: { cookie: await session('someone@example.com') }, body: { id, decision: 'approve' },
  });
  assert.equal(outsider.status, 403);
  assert.equal((await outsider.json()).error, 'not-approver');
});

test('decide: without APPROVERS any signed-in person but the requester may decide', async () => {
  withAdmin();
  const e = env({ APPROVERS: '' });
  const asked = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  const { id } = (await asked.json()).item;
  const resp = await call(e, '/api/import/approvals/decide', {
    method: 'POST', headers: { cookie: await session('someone@example.com') }, body: { id, decision: 'approve' },
  });
  assert.equal(resp.status, 200);
});

test('approve: a page edited after the request is not published (stale)', async () => {
  let preview = 'Mon, 30 Nov 2026 20:00:00 GMT';
  const calls = withAdmin({ preview: () => preview });
  const e = env();
  const asked = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  const { id } = (await asked.json()).item;
  preview = 'Mon, 30 Nov 2026 20:05:00 GMT';
  const resp = await call(e, '/api/import/approvals/decide', {
    method: 'POST', headers: { cookie: await session('lead@example.com') }, body: { id, decision: 'approve' },
  });
  assert.equal(resp.status, 409);
  assert.equal((await resp.json()).error, 'changed');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  const list = await (await call(e, '/api/import/approvals')).json();
  assert.equal(list.items[0].status, 'stale');
});

test('reject: nothing is published; a decided request cannot be decided again', async () => {
  const calls = withAdmin();
  const e = env();
  const asked = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  const { id } = (await asked.json()).item;
  const cookie = await session('lead@example.com');
  const resp = await call(e, '/api/import/approvals/decide', { method: 'POST', headers: { cookie }, body: { id, decision: 'reject', note: 'Bitte Zahlen prüfen' } });
  assert.equal(resp.status, 200);
  const { item } = await resp.json();
  assert.equal(item.status, 'rejected');
  assert.equal(item.decisionNote, 'Bitte Zahlen prüfen');
  assert.equal(item.publishStatus, null);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  const again = await call(e, '/api/import/approvals/decide', { method: 'POST', headers: { cookie }, body: { id, decision: 'approve' } });
  assert.equal(again.status, 409);
  assert.equal((await again.json()).error, 'decided');
  const bad = await call(e, '/api/import/approvals/decide', { method: 'POST', headers: { cookie }, body: { id, decision: 'maybe' } });
  assert.equal(bad.status, 400);
  const unknown = await call(e, '/api/import/approvals/decide', { method: 'POST', headers: { cookie }, body: { id: 999, decision: 'approve' } });
  assert.equal(unknown.status, 404);
});

test('approve: a failed publish is kept as failed with its status', async () => {
  withAdmin({ live: 503 });
  const e = env();
  const asked = await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  const { id } = (await asked.json()).item;
  const resp = await call(e, '/api/import/approvals/decide', {
    method: 'POST', headers: { cookie: await session('lead@example.com') }, body: { id, decision: 'approve' },
  });
  assert.equal(resp.status, 502);
  const { item } = await resp.json();
  assert.equal(item.status, 'failed');
  assert.equal(item.publishStatus, 503);
});

test('list: newest first, filter by status, and whether the caller may decide', async () => {
  withAdmin();
  const e = env();
  await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/media', requestedBy: 'redaktion@example.com' } });
  await call(e, '/api/import/approvals', { method: 'POST', body: { path: '/dbg-de/investor-relations', requestedBy: 'redaktion@example.com' } });
  const lead = await (await call(e, '/api/import/approvals', { headers: { cookie: await session('lead@example.com') } })).json();
  assert.equal(lead.me, 'lead@example.com');
  assert.equal(lead.canDecide, true);
  assert.deepEqual(lead.items.map((i) => i.path), ['/dbg-de/investor-relations', '/dbg-de/media']);
  const editor = await (await call(e, '/api/import/approvals', { headers: { cookie: await session('editor@example.com') } })).json();
  assert.equal(editor.canDecide, false);
  const pending = await (await call(e, '/api/import/approvals?status=pending')).json();
  assert.equal(pending.items.length, 2);
  const approved = await (await call(e, '/api/import/approvals?status=approved')).json();
  assert.equal(approved.items.length, 0);
  const wrong = await call(e, '/api/import/approvals', { method: 'DELETE' });
  assert.equal(wrong.status, 405);
});
