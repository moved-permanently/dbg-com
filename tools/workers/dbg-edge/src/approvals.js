/**
 * Four-eyes publishing for the group site. An editor asks for a previewed page to be published;
 * a second person approves it, and only then the Worker publishes the page with the site key.
 *
 *   GET  /api/import/approvals[?status=]   requests, newest first, plus who asks and whether they
 *                                          may decide
 *   POST /api/import/approvals             { path, note } -> 201, a pending request; the page must
 *                                          have a preview, one pending request per page (one for an
 *                                          older preview turns stale and the new one is taken)
 *   POST /api/import/approvals/decide      { id, decision: approve|reject, note }
 *
 * Rules for a decision: a signed-in person (never the import token), on the APPROVERS list when
 * that is set, and not the person who asked. A request keeps the preview time it was asked for; if
 * the page was previewed again since, approving refuses it as stale, so what gets published is
 * what was approved. The import token may name a demo editor as requester (requestedBy).
 * State in D1 IMPORTS, table approvals.
 */
import { archiveNow } from './archive.js';
import { ApiError } from './api/http.js';

const STATUS = 'https://admin.hlx.page/status/moved-permanently/dbg-com/main';
const LIVE = 'https://admin.hlx.page/live/moved-permanently/dbg-com/main';
const HOST = 'https://deutsche-boerse.goeslive.today';
const TOKEN = 'import token';
const NOTE_MAX = 500;
const STATES = ['pending', 'approved', 'rejected', 'stale', 'failed'];

/** The group page a request is for, or null: /dbg-de or /dbg-en pages only. */
export function approvalPath(value) {
  let path = String(value || '').trim();
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch (e) {
      return null;
    }
  }
  path = path.split(/[?#]/)[0].replace(/\/+$/, '');
  if (path.includes('..') || path.includes('//')) return null;
  return /^\/dbg-(de|en)(\/[\w.-]+)*$/.test(path) ? path : null;
}

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const approverList = (env) => String(env.APPROVERS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const note = (value) => String(value || '').trim().slice(0, NOTE_MAX) || null;

function mayDecide(env, by) {
  if (!by || by === TOKEN) return false;
  const names = approverList(env);
  return !names.length || names.includes(by.toLowerCase());
}

const item = (r) => ({
  id: r.id,
  path: r.path,
  url: `${HOST}${r.path}`,
  note: r.note,
  requestedBy: r.requested_by,
  requestedAt: r.requested_at,
  previewModified: r.preview_modified,
  status: r.status,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  decisionNote: r.decision_note,
  publishStatus: r.publish_status,
});

/** When the page was last previewed (ISO), or null when it has no preview. */
async function previewModified(env, path) {
  const resp = await fetch(`${STATUS}${path}`, { headers: { authorization: `token ${env.ADMIN_API_KEY}` } });
  if (!resp.ok) {
    if (resp.status === 404) return null;
    throw new ApiError(502, 'admin', `the admin service answered ${resp.status}`);
  }
  const { preview } = await resp.json();
  const time = Date.parse(preview?.lastModified);
  return preview?.status === 200 && !Number.isNaN(time) ? new Date(time).toISOString() : null;
}

const byId = (env, id) => env.IMPORTS.prepare('SELECT * FROM approvals WHERE id = ?').bind(id).first();

async function body(request) {
  try {
    return await request.json();
  } catch (e) {
    throw new ApiError(400, 'bad-request', 'the body must be JSON');
  }
}

async function list(url, env, by) {
  const status = url.searchParams.get('status');
  const filter = STATES.includes(status) ? status : null;
  const stmt = filter
    ? env.IMPORTS.prepare('SELECT * FROM approvals WHERE status = ? ORDER BY id DESC LIMIT 100').bind(filter)
    : env.IMPORTS.prepare('SELECT * FROM approvals ORDER BY id DESC LIMIT 100').bind();
  const { results } = await stmt.all();
  return {
    status: 200,
    body: {
      me: by,
      canDecide: mayDecide(env, by),
      approvers: approverList(env).length || null,
      items: results.map(item),
    },
  };
}

async function settle(env, id, fields) {
  const at = new Date().toISOString();
  await env.IMPORTS.prepare(`UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?,
    decision_note = ?, publish_status = ? WHERE id = ?`)
    .bind(fields.status, fields.by, at, fields.note, fields.publish ?? null, id)
    .run();
  return item(await byId(env, id));
}

async function ask(request, env, by) {
  const input = await body(request);
  const path = approvalPath(input.path);
  if (!path) throw new ApiError(400, 'bad-path', 'the path must be a group page under /dbg-de or /dbg-en');
  const modified = await previewModified(env, path);
  if (!modified) throw new ApiError(404, 'not-previewed', `${path} has no preview yet: preview it first`);
  const pending = await env.IMPORTS
    .prepare("SELECT id, preview_modified FROM approvals WHERE path = ? AND status = 'pending'")
    .bind(path)
    .first();
  if (pending && pending.preview_modified === modified) {
    throw new ApiError(409, 'pending', `${path} already waits for approval (request ${pending.id})`);
  }
  if (pending) {
    const replaced = 'the page was previewed again: a new request replaces this one';
    await settle(env, pending.id, { status: 'stale', by: 'system', note: replaced });
  }
  const requester = by === TOKEN ? (note(input.requestedBy) || TOKEN) : by;
  const at = new Date().toISOString();
  const res = await env.IMPORTS.prepare(`INSERT INTO approvals (path, note, requested_by, requested_at,
    preview_modified, status) VALUES (?, ?, ?, ?, ?, 'pending')`)
    .bind(path, note(input.note), requester, at, modified).run();
  const id = res?.meta?.last_row_id;
  const row = id ? await byId(env, id)
    : await env.IMPORTS.prepare('SELECT * FROM approvals WHERE path = ? ORDER BY id DESC LIMIT 1').bind(path).first();
  return { status: 201, body: { item: item(row) } };
}

async function decide(request, env, by) {
  const input = await body(request);
  const decision = String(input.decision || '').toLowerCase();
  if (!['approve', 'reject'].includes(decision)) {
    throw new ApiError(400, 'bad-decision', 'decision must be approve or reject');
  }
  if (by === TOKEN) throw new ApiError(403, 'person-required', 'a person decides: sign in');
  if (!mayDecide(env, by)) throw new ApiError(403, 'not-approver', `${by} is not on the approvers list`);
  const row = await byId(env, Number(input.id) || 0);
  if (!row) throw new ApiError(404, 'not-found', `no approval request ${input.id}`);
  if (row.status !== 'pending') throw new ApiError(409, 'decided', `request ${row.id} is ${row.status} already`);
  if (same(row.requested_by, by)) {
    throw new ApiError(403, 'four-eyes', 'the person who asked cannot approve: a second person decides');
  }
  const fields = { by, note: note(input.note) };
  if (decision === 'reject') {
    return { status: 200, body: { item: await settle(env, row.id, { ...fields, status: 'rejected' }) } };
  }
  const modified = await previewModified(env, row.path);
  if (modified !== row.preview_modified) {
    await settle(env, row.id, { ...fields, status: 'stale' });
    throw new ApiError(409, 'changed', `${row.path} was previewed again after the request: ask again`);
  }
  const resp = await fetch(`${LIVE}${row.path}`, {
    method: 'POST',
    headers: { authorization: `token ${env.ADMIN_API_KEY}` },
  });
  const status = resp.ok ? 'approved' : 'failed';
  const result = await settle(env, row.id, { ...fields, status, publish: resp.status });
  if (resp.ok) await archiveNow(env, row.path);
  return { status: resp.ok ? 200 : 502, body: { item: result } };
}

/** /api/import/approvals[/decide]; `by` is the caller from the import API. */
export async function approvalsApi(request, env, by, sub) {
  const url = new URL(request.url);
  if (sub === 'decide') {
    if (request.method !== 'POST') throw new ApiError(405, 'method-not-allowed', 'only POST');
    return decide(request, env, by);
  }
  if (request.method === 'GET') return list(url, env, by);
  if (request.method === 'POST') return ask(request, env, by);
  throw new ApiError(405, 'method-not-allowed', 'only GET or POST');
}
