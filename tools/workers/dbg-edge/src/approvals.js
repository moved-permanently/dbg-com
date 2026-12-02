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
 *
 * Scheduled publishing (order 83): a request may name a time (`at`: Frankfurt "YYYY-MM-DD HH:MM"
 * or ISO with a zone, in the future); the rows of the DA sheet /schedule become such requests
 * (schedule.js). Approved before its time, a request is `scheduled`; the cron publishes it at the
 * time (runScheduledApprovals), only if the page was not previewed again since the request (else
 * `stale`), five tries at most (then `failed`). Approved after its time, it publishes at once.
 * Not approved, nothing is published. The time and the publish in table approval_schedule.
 *
 * Requests from the sheet (order 92): the requester is not the free-text column "requested by"
 * (kept as a note) but who the admin log names (requesters.js): whoever previewed the sheet in the
 * run that first showed the row (requested_by) and whoever previewed the page version the request
 * is for. Neither may approve. While the log cannot name both, the request stays pending with the
 * note "Anfrage ohne nachweisbaren Antragsteller" and cannot be approved (a reject still works);
 * the cron and every decision try again. Both names in table approval_requesters.
 */
import { archiveNow } from './archive.js';
import { ApiError } from './api/http.js';
import { berlinToIso } from './api/eurex.js';
import { NO_REQUESTER, nameRequesters } from './requesters.js';
import { outbound } from './outbound.js';

const STATUS = 'https://admin.hlx.page/status/moved-permanently/dbg-com/main';
const LIVE = 'https://admin.hlx.page/live/moved-permanently/dbg-com/main';
const HOST = 'https://deutsche-boerse.goeslive.today';
const TOKEN = 'import token';
const NOTE_MAX = 500;
const STATES = ['pending', 'scheduled', 'approved', 'rejected', 'stale', 'failed'];
const MAX_ATTEMPTS = 5;
const SCHEDULE_TABLE = `CREATE TABLE IF NOT EXISTS approval_schedule (approval_id INTEGER PRIMARY KEY,
  publish_at TEXT NOT NULL, published_at TEXT, attempts INTEGER NOT NULL DEFAULT 0)`;
const REQUESTERS_TABLE = `CREATE TABLE IF NOT EXISTS approval_requesters (approval_id INTEGER PRIMARY KEY,
  sheet_modified TEXT, sheet_by TEXT, page_by TEXT, noted TEXT, checked_at TEXT)`;
const SEEN_TABLE = `CREATE TABLE IF NOT EXISTS schedule_seen (path TEXT NOT NULL, at TEXT NOT NULL,
  sheet_modified TEXT NOT NULL, seen_at TEXT NOT NULL, PRIMARY KEY (path, at))`;
/** the note of a request made from a /schedule row */
export const SHEET_NOTE = 'Zeitplan /schedule';
const ready = new WeakSet();

/**
 * creates approval_schedule (order 83), approval_requesters and schedule_seen (order 92) on first
 * use: the live database had none of them before
 */
export async function ensureSchedule(env) {
  if (ready.has(env.IMPORTS)) return;
  await env.IMPORTS.prepare(SCHEDULE_TABLE).bind().run();
  await env.IMPORTS.prepare(REQUESTERS_TABLE).bind().run();
  await env.IMPORTS.prepare(SEEN_TABLE).bind().run();
  ready.add(env.IMPORTS);
}

/** a publish time: Frankfurt "YYYY-MM-DD HH:MM" or ISO with a zone, as ISO UTC; null otherwise */
export function publishTime(value) {
  const v = String(value || '').trim();
  const local = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(v);
  if (local) return berlinToIso(`${local[1]}T${local[2]}:${local[3]}:00`);
  const zoned = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v);
  return zoned ? new Date(v).toISOString() : null;
}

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

/** a request made from the sheet: it has a requesters row, or (before order 92) the sheet note */
const fromSheet = (r) => Boolean(r.q_id) || (r.note === SHEET_NOTE && Boolean(r.publish_at));
/** a request from the sheet for which the log has not named both people yet */
export const requesterMissing = (r) => fromSheet(r) && !(r.sheet_by && r.page_by);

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
  publishAt: r.publish_at ?? null,
  publishedAt: r.published_at ?? null,
  fromSheet: fromSheet(r),
  sheetPreviewedBy: r.sheet_by ?? null,
  pagePreviewedBy: r.page_by ?? null,
  requesterNote: r.noted ?? null,
  requesterMissing: requesterMissing(r),
  requesterProblem: requesterMissing(r) ? NO_REQUESTER : null,
});

/** When the page was last previewed (ISO), or null when it has no preview. */
export async function previewModified(env, path) {
  const resp = await outbound(`${STATUS}${path}`, { headers: { authorization: `token ${env.ADMIN_API_KEY}` } });
  if (!resp.ok) {
    if (resp.status === 404) return null;
    throw new ApiError(502, 'admin', `the admin service answered ${resp.status}`);
  }
  const { preview } = await resp.json();
  const time = Date.parse(preview?.lastModified);
  return preview?.status === 200 && !Number.isNaN(time) ? new Date(time).toISOString() : null;
}

const JOINED = `SELECT a.*, s.publish_at, s.published_at, s.attempts, q.approval_id AS q_id,
  q.sheet_modified, q.sheet_by, q.page_by, q.noted FROM approvals a
  LEFT JOIN approval_schedule s ON s.approval_id = a.id
  LEFT JOIN approval_requesters q ON q.approval_id = a.id`;
const byId = async (env, id) => {
  await ensureSchedule(env);
  return env.IMPORTS.prepare(`${JOINED} WHERE a.id = ?`).bind(id).first();
};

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
  await ensureSchedule(env);
  const stmt = filter
    ? env.IMPORTS.prepare(`${JOINED} WHERE a.status = ? ORDER BY a.id DESC LIMIT 100`).bind(filter)
    : env.IMPORTS.prepare(`${JOINED} ORDER BY a.id DESC LIMIT 100`).bind();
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

/** a pending request (with its publish time, if any); used by ask and by the /schedule sheet */
export async function createRequest(env, {
  path, note: text = null, requester, modified, publishAt = null, requesters = null,
}) {
  await ensureSchedule(env);
  const at = new Date().toISOString();
  const res = await env.IMPORTS.prepare(`INSERT INTO approvals (path, note, requested_by, requested_at,
    preview_modified, status) VALUES (?, ?, ?, ?, ?, 'pending')`)
    .bind(path, text, requester, at, modified).run();
  let id = res?.meta?.last_row_id;
  if (!id) id = (await env.IMPORTS.prepare('SELECT id FROM approvals WHERE path = ? ORDER BY id DESC LIMIT 1').bind(path).first())?.id;
  if (publishAt) {
    await env.IMPORTS.prepare('INSERT INTO approval_schedule (approval_id, publish_at) VALUES (?, ?)')
      .bind(id, publishAt).run();
  }
  if (requesters) {
    await env.IMPORTS.prepare(`INSERT INTO approval_requesters (approval_id, sheet_modified, sheet_by,
      page_by, noted, checked_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(
        id,
        requesters.sheetModified ?? null,
        requesters.sheetBy ?? null,
        requesters.pageBy ?? null,
        requesters.noted ?? null,
        at,
      )
      .run();
  }
  return byId(env, id);
}

/**
 * asks the log again who previewed sheet and page for a sheet request that misses one of them;
 * stores what it names (the sheet previewer becomes requested_by). A request from before order 92
 * has no sheet time: its sheet previewer stays unknown, its old free text becomes the note.
 */
export async function completeRequesters(env, row) {
  if (!requesterMissing(row) || row.status !== 'pending') return row;
  const names = await nameRequesters(env, {
    path: row.path, modified: row.preview_modified, sheetModified: row.sheet_modified,
  });
  const sheetBy = row.sheet_by || names.sheetBy;
  const pageBy = row.page_by || names.pageBy;
  const noted = row.q_id ? row.noted : (row.requested_by || null);
  await env.IMPORTS.prepare(`INSERT INTO approval_requesters (approval_id, sheet_modified, sheet_by,
    page_by, noted, checked_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (approval_id) DO UPDATE SET
    sheet_by = excluded.sheet_by, page_by = excluded.page_by, checked_at = excluded.checked_at`)
    .bind(row.id, row.sheet_modified ?? null, sheetBy, pageBy, noted, new Date().toISOString())
    .run();
  await env.IMPORTS.prepare('UPDATE approvals SET requested_by = ? WHERE id = ?')
    .bind(sheetBy || '', row.id).run();
  return byId(env, row.id);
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
  let publishAt = null;
  if (input.at !== undefined && input.at !== null && String(input.at).trim()) {
    publishAt = publishTime(input.at);
    if (!publishAt || Date.parse(publishAt) <= Date.now()) {
      throw new ApiError(400, 'bad-time', 'the time must be in the future: YYYY-MM-DD HH:MM (Frankfurt time)');
    }
  }
  const row = await createRequest(env, {
    path, note: note(input.note), requester, modified, publishAt,
  });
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
  let row = await byId(env, Number(input.id) || 0);
  if (!row) throw new ApiError(404, 'not-found', `no approval request ${input.id}`);
  if (row.status !== 'pending') throw new ApiError(409, 'decided', `request ${row.id} is ${row.status} already`);
  // a sheet request: who asked comes from the admin log; ask it again if it named nobody yet
  if (requesterMissing(row)) row = await completeRequesters(env, row);
  if (same(row.requested_by, by)) {
    throw new ApiError(403, 'four-eyes', 'the person who asked cannot approve: a second person decides');
  }
  if (decision === 'approve' && fromSheet(row)) {
    if (requesterMissing(row)) {
      throw new ApiError(409, 'no-requester', `${NO_REQUESTER}: the admin log does not name who previewed the schedule sheet and the page yet, so nobody can approve it (a reject works)`);
    }
    if (same(row.sheet_by, by) || same(row.page_by, by)) {
      throw new ApiError(403, 'four-eyes', 'whoever previewed the schedule sheet or the page cannot approve: a second person decides');
    }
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
  // a request for a later time waits for it; the cron publishes it then (runScheduledApprovals)
  if (row.publish_at && Date.parse(row.publish_at) > Date.now()) {
    return { status: 200, body: { item: await settle(env, row.id, { ...fields, status: 'scheduled' }) } };
  }
  const resp = await outbound(`${LIVE}${row.path}`, {
    method: 'POST',
    headers: { authorization: `token ${env.ADMIN_API_KEY}` },
  });
  const status = resp.ok ? 'approved' : 'failed';
  if (row.publish_at) {
    await env.IMPORTS.prepare('UPDATE approval_schedule SET published_at = ?, attempts = attempts + 1 WHERE approval_id = ?')
      .bind(resp.ok ? new Date().toISOString() : null, row.id).run();
  }
  const result = await settle(env, row.id, { ...fields, status, publish: resp.status });
  if (resp.ok) await archiveNow(env, row.path);
  return { status: resp.ok ? 200 : 502, body: { item: result } };
}

/**
 * cron: publishes every scheduled request whose time has come, with the site key, if the page is
 * still the version that was asked for (else stale); a failed publish is tried again, five times
 */
export async function runScheduledApprovals(env, now = new Date()) {
  if (!env.IMPORTS || !env.ADMIN_API_KEY) return [];
  await ensureSchedule(env);
  const { results } = await env.IMPORTS.prepare(`${JOINED} WHERE a.status = 'scheduled'
    AND s.published_at IS NULL AND s.publish_at <= ?`).bind(now.toISOString()).all();
  const done = [];
  await (results || []).reduce((prev, row) => prev.then(async () => {
    const set = (status, publish) => env.IMPORTS.prepare('UPDATE approvals SET status = ?, publish_status = ? WHERE id = ?')
      .bind(status, publish, row.id).run();
    if (await previewModified(env, row.path) !== row.preview_modified) {
      await set('stale', null);
      done.push({ id: row.id, status: 'stale' });
      return;
    }
    const resp = await outbound(`${LIVE}${row.path}`, {
      method: 'POST',
      headers: { authorization: `token ${env.ADMIN_API_KEY}` },
    });
    await env.IMPORTS.prepare('UPDATE approval_schedule SET attempts = attempts + 1, published_at = ? WHERE approval_id = ?')
      .bind(resp.ok ? now.toISOString() : null, row.id).run();
    if (resp.ok) {
      await set('approved', resp.status);
      await archiveNow(env, row.path);
    } else {
      await set((row.attempts || 0) + 1 >= MAX_ATTEMPTS ? 'failed' : 'scheduled', resp.status);
    }
    done.push({ id: row.id, status: resp.status });
  }), Promise.resolve());
  return done;
}

/** the latest request for a page and time (a /schedule row), or null */
export async function requestFor(env, path, publishAt) {
  await ensureSchedule(env);
  return env.IMPORTS.prepare(`${JOINED} WHERE a.path = ? AND s.publish_at = ? ORDER BY a.id DESC LIMIT 1`)
    .bind(path, publishAt).first();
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
