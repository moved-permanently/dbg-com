/* order 92: the requester of a /schedule row comes from the admin log, never from free text */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { signSession } from '../tools/workers/dbg-edge/src/gate.js';
import { previewerAt, NO_REQUESTER } from '../tools/workers/dbg-edge/src/requesters.js';
import { decideView } from '../blocks/approvals/approvals-core.js';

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
const ADMIN = 'https://admin.hlx.page';
const SITE = 'moved-permanently/dbg-com/main';
const SHEET = 'https://main--dbg-com--moved-permanently.aem.page/schedule.json';
const LOG = `${ADMIN}/log/${SITE}`;
const env = () => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ADMIN_API_KEY: 'admin-key',
  LOG_KEY_COM: 'log-key-com',
  LOG_KEY_EUREX: 'log-key-eurex',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  GATE_COOKIE_KEY: KEY,
  APPROVERS: 'approver@example.com, lead@example.com, third@example.com',
});

const PAGE = '/dbg-de/demo/geplante-veroeffentlichung';
const PAGE_PREVIEW = 'Mon, 04 Jan 2027 20:00:03 GMT';
const SHEET_PREVIEW = 'Mon, 04 Jan 2027 20:05:02 GMT';
const preview = (path, user, http, status = 200, method = 'POST') => ({
  timestamp: Date.parse(http) - 2000, method, route: 'preview', path, user, status, duration: 1800,
});

/** the sheet, the preview times of page and sheet, the admin log (or its failure) and publish */
function withAdmin({ rows = [], log = [], logStatus = 200 } = {}) {
  const calls = [];
  const state = { log, logStatus };
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const method = init.method || 'GET';
    calls.push({ url, method, headers: new Headers(init.headers || {}) });
    if (url === SHEET) return Response.json({ total: rows.length, data: rows });
    if (url.startsWith(`${ADMIN}/status/${SITE}/`)) {
      const lastModified = url.endsWith('/schedule.json') ? SHEET_PREVIEW : PAGE_PREVIEW;
      return Response.json({ preview: { status: 200, lastModified }, live: { status: 200 } });
    }
    if (url.startsWith(LOG)) {
      if (state.logStatus !== 200) return new Response('', { status: state.logStatus });
      return Response.json({ entries: state.log });
    }
    if (url.startsWith(`${ADMIN}/live/${SITE}/`) && method === 'POST') return new Response('{}', { status: 200 });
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
const decide = (e, user, id, decision = 'approve') => call(e, '/api/import/approvals/decide', { method: 'POST', user, body: { id, decision } });

const FUTURE = new Date(Date.now() + 2 * 3600000);
const AT = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(FUTURE).replace(',', '');
const NOW = new Date(Date.now() + 60000).toISOString();

/** one row; approver@ previewed the sheet, editor@ the page (unless given otherwise) */
async function requested({
  sheetBy = 'approver@example.com', pageBy = 'editor@example.com', note, log, logStatus,
} = {}) {
  const e = env();
  const row = { path: PAGE, 'publish at': AT, ...(note ? { 'requested by': note } : {}) };
  const a = withAdmin({
    rows: [row],
    log: log ?? [preview(PAGE, pageBy, PAGE_PREVIEW), preview('/schedule.json', sheetBy, SHEET_PREVIEW)],
    logStatus,
  });
  await cron(e, NOW);
  const [item] = await approvals(e);
  return { e, a, item };
}

test('previewerAt: the person of the last successful preview that made this version, never the site key', () => {
  const at = 'Mon, 04 Jan 2027 20:00:03 GMT';
  const log = [
    preview(PAGE, 'early@example.com', 'Mon, 04 Jan 2027 19:59:10 GMT'),
    preview(PAGE, 'Editor@Example.com', at),
    preview(PAGE, 'failed@example.com', 'Mon, 04 Jan 2027 20:00:02 GMT', 403),
    preview(PAGE, 'reader@example.com', 'Mon, 04 Jan 2027 20:00:03 GMT', 200, 'GET'),
    preview('/dbg-de/other', 'other@example.com', at),
    preview(PAGE, 'later@example.com', 'Mon, 04 Jan 2027 20:10:00 GMT'),
  ];
  assert.equal(previewerAt(log, [PAGE], new Date(Date.parse(at)).toISOString()), 'editor@example.com');
  assert.equal(previewerAt([preview(PAGE, 'helix@adobe.com', at), preview(PAGE, 'early@example.com', 'Mon, 04 Jan 2027 19:59:50 GMT')], [PAGE], at), null, 'the site key made it: no person, and no older one instead');
  assert.equal(previewerAt([preview(PAGE, 'old@example.com', 'Mon, 04 Jan 2027 18:00:00 GMT')], [PAGE], at), null, 'no entry for this version');
  assert.equal(previewerAt([], [PAGE], at), null);
  assert.equal(previewerAt([preview('/schedule', 'sheet@example.com', at)], ['/schedule.json', '/schedule'], at), 'sheet@example.com');
});

test('the requester is whoever previewed the sheet; whoever previewed the page is stored too', async () => {
  const { item } = await requested();
  assert.equal(item.status, 'pending');
  assert.equal(item.requestedBy, 'approver@example.com');
  assert.equal(item.sheetPreviewedBy, 'approver@example.com');
  assert.equal(item.pagePreviewedBy, 'editor@example.com');
  assert.equal(item.requesterMissing, false);
});

test('an approver who previewed the sheet cannot approve the request', async () => {
  const { e, a, item } = await requested({ sheetBy: 'approver@example.com', pageBy: 'editor@example.com' });
  const r = await decide(e, 'approver@example.com', item.id);
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, 'four-eyes');
  assert.equal((await approvals(e))[0].status, 'pending');
  assert.equal(a.publishes().length, 0);
});

test('an approver who previewed the page cannot approve the request', async () => {
  const { e, item } = await requested({ sheetBy: 'editor@example.com', pageBy: 'lead@example.com' });
  const r = await decide(e, 'lead@example.com', item.id);
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, 'four-eyes');
  assert.equal((await approvals(e))[0].status, 'pending');
});

test('a second person (neither previewer) can approve: the request is scheduled', async () => {
  const { e, item } = await requested({ sheetBy: 'approver@example.com', pageBy: 'lead@example.com' });
  const r = await decide(e, 'third@example.com', item.id);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.item.status, 'scheduled');
  assert.equal(body.item.decidedBy, 'third@example.com');
});

test('free text in "requested by" changes nothing: it is a note, not the identity', async () => {
  // the column names someone else: the approver who previewed the sheet is still refused
  const one = await requested({ sheetBy: 'approver@example.com', pageBy: 'editor@example.com', note: 'someone@example.com' });
  assert.equal(one.item.requestedBy, 'approver@example.com');
  assert.equal(one.item.requesterNote, 'someone@example.com');
  assert.equal((await decide(one.e, 'approver@example.com', one.item.id)).status, 403);
  // the column names an approver who previewed nothing: that approver may still decide
  const two = await requested({ sheetBy: 'editor@example.com', pageBy: 'editor@example.com', note: 'lead@example.com' });
  assert.equal((await decide(two.e, 'lead@example.com', two.item.id)).status, 200);
});

test('the log cannot name a person: pending with a note, cannot be approved until it can', async () => {
  const setups = [
    { logStatus: 503 },
    { log: [] },
    { log: [preview(PAGE, 'editor@example.com', PAGE_PREVIEW), preview('/schedule.json', 'helix@adobe.com', SHEET_PREVIEW)] },
  ];
  for (const setup of setups) {
    // eslint-disable-next-line no-await-in-loop
    const { e, a, item } = await requested(setup);
    assert.equal(item.status, 'pending', JSON.stringify(setup));
    assert.equal(item.requesterMissing, true);
    assert.equal(item.requesterProblem, NO_REQUESTER);
    assert.notEqual(item.requestedBy, 'Zeitplan-Sheet', 'no fallback to a fixed text');
    // eslint-disable-next-line no-await-in-loop
    const r = await decide(e, 'third@example.com', item.id);
    assert.equal(r.status, 409);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await r.json()).error, 'no-requester');
    assert.equal(a.publishes().length, 0);
  }
  // once the log has the entries, the next run names both and a second person can approve
  const { e, a, item } = await requested({ log: [] });
  a.state.log = [preview(PAGE, 'editor@example.com', PAGE_PREVIEW), preview('/schedule.json', 'approver@example.com', SHEET_PREVIEW)];
  await cron(e, new Date(Date.parse(NOW) + 60000).toISOString());
  const named = (await approvals(e))[0];
  assert.deepEqual([named.requesterMissing, named.requestedBy, named.pagePreviewedBy], [false, 'approver@example.com', 'editor@example.com']);
  assert.equal((await decide(e, 'approver@example.com', item.id)).status, 403);
  assert.equal((await decide(e, 'third@example.com', item.id)).status, 200);
});

test('a request without a provable requester can still be rejected', async () => {
  const { e, item } = await requested({ logStatus: 503 });
  const r = await decide(e, 'third@example.com', item.id, 'reject');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).item.status, 'rejected');
});

test('the sheet previewer is taken from the run that first showed the row, not a later preview', async () => {
  const { e, a, item } = await requested({ log: [] });
  // the sheet is previewed again later by someone else; the first sighting still counts
  a.state.log = [
    preview(PAGE, 'editor@example.com', PAGE_PREVIEW),
    preview('/schedule.json', 'approver@example.com', SHEET_PREVIEW),
    preview('/schedule.json', 'lead@example.com', 'Mon, 04 Jan 2027 21:00:00 GMT'),
  ];
  await cron(e, new Date(Date.parse(NOW) + 60000).toISOString());
  const [now] = await approvals(e);
  assert.equal(now.id, item.id);
  assert.equal(now.requestedBy, 'approver@example.com');
});

test('the Freigaben view: no approve for either previewer, and the note when no requester is provable', () => {
  const ctx = (me) => ({ me, canDecide: true });
  const item = {
    status: 'pending', requestedBy: 'approver@example.com', sheetPreviewedBy: 'approver@example.com', pagePreviewedBy: 'lead@example.com', requesterMissing: false,
  };
  assert.equal(decideView(item, ctx('approver@example.com'), 'de').canDecide, false);
  assert.equal(decideView(item, ctx('lead@example.com'), 'de').canDecide, false);
  assert.match(decideView(item, ctx('lead@example.com'), 'de').reason, /Vorschau/);
  assert.equal(decideView(item, ctx('third@example.com'), 'de').canDecide, true);
  const missing = decideView({ status: 'pending', requestedBy: '', requesterMissing: true }, ctx('third@example.com'), 'de');
  assert.equal(missing.canApprove, false);
  assert.equal(missing.reason, 'Anfrage ohne nachweisbaren Antragsteller: Freigeben geht erst, wenn das Admin-Protokoll die Person nennt.');
});
