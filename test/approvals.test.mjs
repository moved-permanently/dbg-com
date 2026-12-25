import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUSES, REFRESH_MS, NOTE_MAX, parseStatus, statusQuery, listRequest, askRequest, decideRequest,
  validateAsk, askError, decideError, decideView, rowView, formatBerlin, pagePaths, addItem,
  replaceItem, summaryLine, isApprovalHost, loadApprovals, ask, decide, label,
} from '../blocks/approvals/approvals-core.js';

/* answers in the contract shape (docs/api/README.md, "Four-eyes publishing") */
const PENDING = {
  id: 7,
  path: '/dbg-de/media',
  url: 'https://deutsche-boerse.goeslive.today/dbg-de/media',
  note: 'Neue Pressemitteilung oben',
  requestedBy: 'Editor@Adobe.com',
  requestedAt: '2026-11-30T21:05:00.000Z',
  previewModified: '2026-11-30T21:01:30.000Z',
  status: 'pending',
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  publishStatus: null,
};
const APPROVED = {
  ...PENDING,
  id: 6,
  path: '/dbg-en/media',
  url: 'https://deutsche-boerse.goeslive.today/dbg-en/media',
  status: 'approved',
  decidedBy: 'approver@adobe.com',
  decidedAt: '2026-11-30T21:10:00.000Z',
  decisionNote: 'passt',
  publishStatus: 200,
};
const LIST = {
  me: 'approver@adobe.com', canDecide: true, approvers: 2, items: [PENDING, APPROVED],
};

function stub(status, body) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}

test('statuses, refresh and note length', () => {
  assert.equal(REFRESH_MS, 30000);
  assert.equal(NOTE_MAX, 500);
  assert.deepEqual(STATUSES.map((s) => label(s)), ['Offen', 'Freigegeben, geplant', 'Freigegeben', 'Abgelehnt', 'Veraltet', 'Fehlgeschlagen', 'Alle']);
  assert.equal(label('pending', 'en'), 'Pending');
});

test('the status filter in the address: pending by default, unknown values dropped', () => {
  assert.equal(parseStatus(''), 'pending');
  assert.equal(parseStatus('?status=approved'), 'approved');
  assert.equal(parseStatus('?status=all'), 'all');
  assert.equal(parseStatus('?status=gone'), 'pending');
  assert.equal(statusQuery('pending'), '');
  assert.equal(statusQuery('stale'), '?status=stale');
  assert.equal(parseStatus(statusQuery('failed')), 'failed');
});

test('requests: same origin with credentials, JSON bodies', () => {
  assert.equal(listRequest('pending').url, '/api/import/approvals?status=pending');
  assert.equal(listRequest('all').url, '/api/import/approvals', 'all asks without a status');
  assert.equal(listRequest('all').init.credentials, 'include');
  const a = askRequest('/dbg-de/media', 'bitte');
  assert.equal(a.url, '/api/import/approvals');
  assert.equal(a.init.method, 'POST');
  assert.equal(a.init.credentials, 'include');
  assert.equal(a.init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(a.init.body), { path: '/dbg-de/media', note: 'bitte' });
  const d = decideRequest(7, 'approve', '');
  assert.equal(d.url, '/api/import/approvals/decide');
  assert.deepEqual(JSON.parse(d.init.body), { id: 7, decision: 'approve', note: '' });
});

test('validating the ask: group pages only, a URL becomes its path, note trimmed to 500', () => {
  assert.deepEqual(validateAsk(' /dbg-de/media/ ', ' bitte '), { path: '/dbg-de/media', note: 'bitte' });
  assert.deepEqual(validateAsk('https://deutsche-boerse.goeslive.today/dbg-en/media?x=1', ''), { path: '/dbg-en/media', note: '' });
  assert.equal(validateAsk('/dbg-de', '').path, '/dbg-de');
  assert.equal(validateAsk('dbg-de/media', '').path, '/dbg-de/media');
  assert.deepEqual(validateAsk('/ex-en/markets', ''), { error: 'bad-path', message: 'Nur Seiten unter /dbg-de oder /dbg-en.' });
  assert.equal(validateAsk('/dbg-dex/x', '').error, 'bad-path');
  assert.equal(validateAsk('', '').error, 'bad-path');
  assert.equal(validateAsk('/dbg-de/x', 'x'.repeat(600)).note.length, 500);
});

test('ask errors in German', () => {
  assert.equal(askError(404, { error: 'not-previewed' }).message, 'Diese Seite hat noch keine Vorschau. Bitte zuerst in DA die Vorschau erzeugen.');
  assert.equal(askError(409, { error: 'pending' }).message, 'Für diese Seite wartet schon eine Anfrage.');
  assert.equal(askError(400, { error: 'bad-path' }).message, 'Nur Seiten unter /dbg-de oder /dbg-en.');
  assert.equal(askError(401, {}).kind, 'signin');
  assert.equal(askError(0).kind, 'unreachable');
  assert.match(askError(500, { message: 'boom' }).message, /500/);
});

test('decide errors in German', () => {
  assert.equal(decideError(403, { error: 'four-eyes' }).message, 'Eigene Anfrage: eine zweite Person gibt frei.');
  assert.equal(decideError(403, { error: 'not-approver' }).message, 'Nur Freigebende entscheiden.');
  assert.equal(decideError(409, { error: 'changed' }).message, 'Die Seite wurde nach der Anfrage geändert. Bitte neu anfordern.');
  assert.match(decideError(409, { error: 'decided' }).message, /bereits entschieden/);
  assert.match(decideError(403, { error: 'person-required' }).message, /Person/);
  assert.match(decideError(404, { error: 'not-found' }).message, /nicht gefunden/);
  assert.equal(decideError(502, { item: { ...APPROVED, status: 'failed', publishStatus: 403 } }).message, 'Die Veröffentlichung ist fehlgeschlagen (Status 403).');
  assert.equal(decideError(401, {}).kind, 'signin');
});

test('who may decide: an approver, not the requester (case-insensitive), pending only', () => {
  // canApprove since order 92 (false for a sheet request whose requester the log cannot name)
  assert.deepEqual(decideView(PENDING, LIST), { canDecide: true, canApprove: true, reason: null });
  assert.deepEqual(decideView(PENDING, { ...LIST, me: 'editor@adobe.com' }), { canDecide: false, canApprove: false, reason: 'Eigene Anfrage: eine zweite Person gibt frei.' });
  assert.deepEqual(decideView(PENDING, { ...LIST, canDecide: false }), { canDecide: false, canApprove: false, reason: 'Nur Freigebende entscheiden.' });
  assert.deepEqual(decideView(APPROVED, LIST), { canDecide: false, canApprove: false, reason: null }, 'decided requests show no buttons and no reason');
});

test('Berlin time as dd.mm.yyyy HH:MM', () => {
  assert.equal(formatBerlin('2026-11-30T21:05:00.000Z'), '30.11.2026 22:05');
  assert.equal(formatBerlin('2026-07-01T10:00:00Z'), '01.07.2026 12:00');
  assert.equal(formatBerlin(null), '');
});

test('row view: page link, times, decision and, once approved, live, audit and versions links', () => {
  const p = rowView(PENDING);
  assert.equal(p.href, 'https://deutsche-boerse.goeslive.today/dbg-de/media');
  assert.equal(p.requestedAt, '30.11.2026 22:05');
  assert.equal(p.preview, '30.11.2026 22:01');
  assert.equal(p.statusLabel, 'Offen');
  assert.equal(p.decided, null);
  assert.equal(p.links, null);
  const a = rowView(APPROVED);
  assert.deepEqual(a.decided, {
    by: 'approver@adobe.com', at: '30.11.2026 22:10', note: 'passt', publishStatus: 200,
  });
  assert.deepEqual(a.links, {
    live: 'https://deutsche-boerse.goeslive.today/dbg-en/media',
    audit: '/migration-status/audit?path=%2Fdbg-en%2Fmedia',
    versions: '/dbg-de/demo/seitenarchiv?path=%2Fdbg-en%2Fmedia',
  });
  assert.equal(rowView(APPROVED, 'en').links.audit, '/migration-status/change-log?path=%2Fdbg-en%2Fmedia');
  assert.equal(rowView({ ...APPROVED, status: 'failed' }).links, null);
  assert.equal(rowView({ ...PENDING, url: 'javascript:x', path: '/dbg-de/x' }).href, 'https://deutsche-boerse.goeslive.today/dbg-de/x');
});

test('datalist paths: /dbg-de and /dbg-en pages from the query index, sorted', () => {
  assert.deepEqual(pagePaths({
    data: [{ path: '/dbg-en/media' }, { path: '/dbg-de' }, { path: '/migration-status/audit' }, { path: '/dbg-de/media' }, { path: '/dbg-de' }, {}],
  }), ['/dbg-de', '/dbg-de/media', '/dbg-en/media']);
  assert.deepEqual(pagePaths(undefined), []);
});

test('the list after a new request and after a decision', () => {
  const items = [APPROVED];
  assert.deepEqual(addItem(items, PENDING).map((i) => i.id), [7, 6]);
  assert.deepEqual(addItem([PENDING, APPROVED], { ...PENDING, note: 'x' }).map((i) => i.id), [7, 6], 'no doubles');
  const decided = replaceItem([PENDING, APPROVED], { ...PENDING, status: 'rejected' });
  assert.equal(decided[0].status, 'rejected');
  assert.equal(decided.length, 2);
});

test('status line and host', () => {
  assert.equal(summaryLine(3, '2026-11-30T21:20:05Z', 'pending'), 'Stand 22:20:05 · 3 Anfragen: Offen');
  assert.equal(summaryLine(1, '2026-11-30T21:20:05Z', 'all'), 'Stand 22:20:05 · 1 Anfrage: Alle');
  assert.equal(summaryLine(0, '2026-11-30T21:20:05Z', 'approved', 'en'), 'Updated 22:20:05 · 0 requests: Approved');
  assert.equal(isApprovalHost('deutsche-boerse.goeslive.today'), true);
  assert.equal(isApprovalHost('main--dbg-com--moved-permanently.aem.page'), false);
  assert.equal(isApprovalHost('deutsche-boerse.goeslive.today.evil.example'), false);
});

test('list, ask and decide against stubbed answers', async () => {
  const l = stub(200, LIST);
  const r = await loadApprovals('pending', { fetchFn: l.fn });
  assert.equal(r.items.length, 2);
  assert.equal(r.me, 'approver@adobe.com');
  assert.equal(l.calls[0].url, '/api/import/approvals?status=pending');
  assert.equal((await loadApprovals('pending', { fetchFn: stub(401, {}).fn })).status, 401);
  assert.equal((await loadApprovals('pending', { fetchFn: stub('offline').fn })).status, 0);

  const created = await ask('/dbg-de/media', 'bitte', { fetchFn: stub(201, { item: PENDING }).fn });
  assert.equal(created.item.id, 7);
  const refused = await ask('/dbg-de/media', '', { fetchFn: stub(409, { error: 'pending', message: '…' }).fn });
  assert.equal(refused.error.message, 'Für diese Seite wartet schon eine Anfrage.');
  const invalid = await ask('/ex-en', '', { fetchFn: stub(201, { item: PENDING }).fn });
  assert.equal(invalid.error.message, 'Nur Seiten unter /dbg-de oder /dbg-en.', 'checked before asking');

  const approved = await decide(7, 'approve', '', { fetchFn: stub(200, { item: { ...PENDING, status: 'approved', publishStatus: 200 } }).fn });
  assert.equal(approved.item.status, 'approved');
  const failed = await decide(7, 'approve', '', { fetchFn: stub(502, { item: { ...PENDING, status: 'failed', publishStatus: 403 } }).fn });
  assert.equal(failed.item.status, 'failed', 'a failed publish keeps its item for the list');
  assert.equal(failed.error.message, 'Die Veröffentlichung ist fehlgeschlagen (Status 403).');
  const stale = await decide(7, 'approve', '', { fetchFn: stub(409, { error: 'changed', message: '…' }).fn });
  assert.equal(stale.error.message, 'Die Seite wurde nach der Anfrage geändert. Bitte neu anfordern.');
});
