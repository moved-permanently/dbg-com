import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { auditEntries } from '../tools/workers/dbg-edge/src/audit.js';

const env = (extra = {}) => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: {},
  ADMIN_API_KEY: 'admin-key',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  LOG_KEY_COM: 'log-com',
  LOG_KEY_EUREX: 'log-eurex',
  ...extra,
});

const entry = (minute, method, route, path, user = 'editor@example.com', status = 200) => ({
  timestamp: Date.parse(`2026-11-30T20:${String(minute).padStart(2, '0')}:00Z`),
  contentBusId: 'bbc441aa',
  duration: 1500,
  status,
  method,
  route,
  path,
  user,
  ip: '203.0.113.7',
  org: 'moved-permanently',
});

/** The admin log of each site answers `logs[site]`, in pages of `pages[site]` when given. */
function withLog(logs, pages = {}) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = new URL(typeof req === 'string' ? req : req.url);
    calls.push({ url: url.href, headers: new Headers(init.headers || {}) });
    const m = /^\/log\/moved-permanently\/(dbg-com|dbg-eurex)\/main$/.exec(url.pathname);
    if (url.hostname !== 'admin.hlx.page' || !m) return new Response('unexpected', { status: 500 });
    const site = m[1];
    if (pages[site] && !url.searchParams.get('nextToken')) {
      return Response.json({ entries: pages[site], nextToken: 'NEXT', links: { next: `${url.origin}${url.pathname}?nextToken=NEXT` } });
    }
    return Response.json({ entries: logs[site] || [] });
  };
  return calls;
}

const auth = { authorization: 'Bearer import-token' };
const call = (e, path, headers = auth) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, { headers }), e);

test('auditEntries: who did what where and when; reads and network details are left out', () => {
  const items = auditEntries([
    entry(1, 'POST', 'preview', '/dbg-de/media'),
    entry(2, 'POST', 'live', '/dbg-de/media'),
    entry(3, 'DELETE', 'live', '/dbg-de/alt'),
    entry(4, 'GET', 'status', '/dbg-de/media'),
    entry(5, 'POST', 'index', '/dbg-de/media'),
    entry(6, 'POST', 'code', '/*', 'github'),
    entry(7, 'POST', 'live', '/dbg-de/x', 'editor@example.com', 403),
  ], 'dbg-com');
  assert.deepEqual(items[0], {
    at: '2026-11-30T20:01:00.000Z',
    site: 'dbg-com',
    brand: 'Deutsche Börse Group',
    action: 'preview',
    path: '/dbg-de/media',
    user: 'editor@example.com',
    status: 200,
    ms: 1500,
  });
  assert.deepEqual(items.map((i) => i.action), ['preview', 'publish', 'unpublish', 'index', 'code', 'publish']);
  assert.ok(items.every((i) => !('ip' in i) && !('contentBusId' in i)));
  assert.equal(items[5].status, 403, 'refused attempts stay in the trail');
  assert.equal(auditEntries([entry(1, 'POST', 'live', '/ex-en')], 'dbg-eurex')[0].brand, 'Eurex');
});

test('GET /api/import/audit: both brands merged, newest first, filtered; only signed in', async () => {
  const calls = withLog({
    'dbg-com': [entry(10, 'POST', 'preview', '/dbg-de/media'), entry(12, 'POST', 'live', '/dbg-de/media', 'ben@example.com')],
    'dbg-eurex': [entry(11, 'POST', 'live', '/ex-en'), entry(13, 'GET', 'status', '/ex-en')],
  });
  const res = await call(env(), '/api/import/audit?since=24h');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => `${i.at.slice(14, 16)} ${i.site} ${i.action}`), [
    '12 dbg-com publish', '11 dbg-eurex publish', '10 dbg-com preview',
  ]);
  assert.equal(body.since, '24h');
  const com = calls.find((c) => c.url.includes('/dbg-com/'));
  assert.equal(com.headers.get('authorization'), 'token log-com');
  assert.equal(new URL(com.url).searchParams.get('since'), '24h');
  assert.equal(calls.find((c) => c.url.includes('/dbg-eurex/')).headers.get('authorization'), 'token log-eurex');
  const filtered = await (await call(env(), '/api/import/audit?path=/dbg-de&action=publish')).json();
  assert.deepEqual(filtered.items.map((i) => i.user), ['ben@example.com']);
  assert.equal((await call(env(), '/api/import/audit?user=ben@example.com')).status, 200);
  assert.equal((await call(env(), '/api/import/audit', {})).status, 401);
  assert.equal((await call(env(), '/api/import/audit?since=yesterday')).status, 400);
  assert.equal((await call(env(), '/api/import/audit?since=30d')).status, 400, 'at most 7 days');
  assert.equal((await call(env({ LOG_KEY_COM: undefined }), '/api/import/audit')).status, 503);
});

test('the audit follows the next page of a site log and stops at the limit', async () => {
  withLog(
    { 'dbg-com': [entry(1, 'POST', 'preview', '/dbg-de/a')], 'dbg-eurex': [] },
    { 'dbg-com': [entry(2, 'POST', 'preview', '/dbg-de/b'), entry(3, 'POST', 'live', '/dbg-de/b')] },
  );
  const body = await (await call(env(), '/api/import/audit')).json();
  assert.deepEqual(body.items.map((i) => i.path), ['/dbg-de/b', '/dbg-de/b', '/dbg-de/a']);
  const limited = await (await call(env(), '/api/import/audit?limit=2')).json();
  assert.equal(limited.items.length, 2);
});

/* order 38: the people behind the Worker's publishes, from D1 IMPORTS */
const at = (iso) => ({ at: iso });
const item = (iso, action, path, user = 'helix@adobe.com', site = 'dbg-com') => ({
  ...at(iso), site, brand: site === 'dbg-com' ? 'Deutsche Börse Group' : 'Eurex', action, path, user, status: 200, ms: 900,
});
const SOURCES = {
  approvals: [{
    path: '/dbg-de/media/x', requested_by: 'anna@example.com', decided_by: 'ben@example.com', decided_at: '2026-11-30T21:00:03.200Z',
  }],
  schedule: [{
    path: '/dbg-de/demo/geplante-veroeffentlichung', at: '2026-11-30T19:27:00.000Z', done_at: '2026-11-30T19:27:27.400Z', status: 200,
  }],
  runs: [
    {
      feed: 'eqs', path: '/dbg-de/feeds/eqs/20261130-183539-a', at: '2026-11-30T18:35:39.100Z', total_ms: 2600, by: 'ben@example.com', plan: null,
    },
    {
      feed: 'xetra', path: '/dbg-de/produktsuche', at: '2026-11-30T17:00:00.000Z', total_ms: 9000, by: 'import plan', plan: 'xetra-taeglich',
    },
  ],
};

test('withSources: four-eyes, schedule and import publishes name where they came from; user stays as logged', async () => {
  const { withSources } = await import('../tools/workers/dbg-edge/src/audit.js');
  const items = withSources([
    item('2026-11-30T21:00:02.000Z', 'publish', '/dbg-de/media/x'),
    item('2026-11-30T19:27:26.000Z', 'publish', '/dbg-de/demo/geplante-veroeffentlichung'),
    item('2026-11-30T18:35:40.000Z', 'preview', '/dbg-de/feeds/eqs/20261130-183539-a'),
    item('2026-11-30T18:35:41.000Z', 'publish', '/dbg-de/feeds/eqs/20261130-183539-a'),
    item('2026-11-30T17:00:05.000Z', 'publish', '/dbg-de/produktsuche'),
  ], SOURCES);
  assert.deepEqual(items[0], {
    ...item('2026-11-30T21:00:02.000Z', 'publish', '/dbg-de/media/x'), via: 'four-eyes', requestedBy: 'anna@example.com', approvedBy: 'ben@example.com',
  });
  assert.equal(items[1].via, 'schedule');
  assert.equal(items[1].scheduledAt, '2026-11-30T19:27:00.000Z');
  assert.equal(items[1].user, 'helix@adobe.com', 'the log user is kept');
  ['preview', 'publish'].forEach((a, i) => {
    assert.equal(items[2 + i].via, 'import', a);
    assert.equal(items[2 + i].feed, 'eqs');
    assert.equal(items[2 + i].startedBy, 'ben@example.com');
  });
  assert.equal(items[4].plan, 'xetra-taeglich');
  assert.equal(items[4].feed, 'xetra');
});

test('withSources: no match outside the tolerance, for people, for other actions and for Eurex', async () => {
  const { withSources } = await import('../tools/workers/dbg-edge/src/audit.js');
  const items = withSources([
    item('2026-11-30T19:37:26.000Z', 'publish', '/dbg-de/demo/geplante-veroeffentlichung'), // 10 min later
    item('2026-11-30T19:27:30.000Z', 'publish', '/dbg-de/demo/geplante-veroeffentlichung', 'benp@adobe.com'),
    item('2026-11-30T19:27:28.000Z', 'unpublish', '/dbg-de/demo/geplante-veroeffentlichung'),
    item('2026-11-30T19:27:26.000Z', 'publish', '/dbg-de/demo/geplante-veroeffentlichung', 'helix@adobe.com', 'dbg-eurex'),
    item('2026-11-30T21:00:02.000Z', 'publish', '/dbg-de/media/other'),
  ], SOURCES);
  items.forEach((i) => assert.equal(i.via, undefined, `${i.at} ${i.user} ${i.action} ${i.site}`));
  assert.equal(withSources([item('2026-11-30T21:00:02.000Z', 'publish', '/dbg-de/media/x')], {})[0].via, undefined, 'no sources');
});

test('withSources: when two sources fit, the one closest in time wins', async () => {
  const { withSources } = await import('../tools/workers/dbg-edge/src/audit.js');
  const [one] = withSources([item('2026-11-30T19:27:26.000Z', 'publish', '/dbg-de/demo/geplante-veroeffentlichung')], {
    ...SOURCES,
    approvals: [{
      path: '/dbg-de/demo/geplante-veroeffentlichung', requested_by: 'a@x.test', decided_by: 'b@x.test', decided_at: '2026-11-30T19:28:50.000Z',
    }],
  });
  assert.equal(one.via, 'schedule');
});

test('GET /api/import/audit: one D1 batch of three statements bounded by since; the user filter finds requester and approver', async () => {
  const prepared = [];
  let batches = 0;
  const IMPORTS = {
    prepare: (sql) => {
      const st = { sql, args: [] };
      prepared.push(st);
      return { bind: (...a) => { st.args = a; return { st }; } };
    },
    batch: async (list) => {
      batches += 1;
      return list.map(({ st }) => {
        if (/FROM approvals/.test(st.sql)) return { results: SOURCES.approvals };
        if (/FROM schedule/.test(st.sql)) return { results: SOURCES.schedule };
        return { results: SOURCES.runs };
      });
    },
  };
  const real = globalThis.fetch;
  withLog({
    'dbg-com': [
      { ...entry(0, 'POST', 'live', '/dbg-de/media/x', 'helix@adobe.com'), timestamp: Date.parse('2026-11-30T21:00:02.000Z') },
      entry(5, 'POST', 'preview', '/dbg-de/other', 'anna@example.com'),
    ],
  });
  try {
    const res = await call(env({ IMPORTS }), '/api/import/audit?since=24h');
    assert.equal(res.status, 200);
    const body = await res.json();
    const enriched = body.items.find((i) => i.path === '/dbg-de/media/x');
    assert.equal(enriched.via, 'four-eyes');
    assert.equal(enriched.approvedBy, 'ben@example.com');
    assert.equal(batches, 1, 'one round trip');
    assert.equal(prepared.length, 3, 'one statement per source');
    prepared.forEach((st) => assert.match(String(st.args[0]), /^\d{4}-\d{2}-\d{2}T/, 'bounded by the since window'));
    const byApprover = await (await call(env({ IMPORTS }), '/api/import/audit?since=24h&user=ben@example.com')).json();
    assert.deepEqual(byApprover.items.map((i) => i.path), ['/dbg-de/media/x']);
    const byRequester = await (await call(env({ IMPORTS }), '/api/import/audit?since=24h&user=anna@example.com')).json();
    assert.deepEqual(byRequester.items.map((i) => i.path).sort(), ['/dbg-de/media/x', '/dbg-de/other']);
  } finally {
    globalThis.fetch = real;
  }
});

test('GET /api/import/audit: without the import database the log is answered as it is', async () => {
  const real = globalThis.fetch;
  withLog({ 'dbg-com': [entry(1, 'POST', 'live', '/dbg-de/media', 'helix@adobe.com')] });
  try {
    const body = await (await call(env({ IMPORTS: {} }), '/api/import/audit?since=24h')).json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].via, undefined);
  } finally {
    globalThis.fetch = real;
  }
});

test('GET /api/import/audit: user= matches part of an address in any case', async () => {
  const real = globalThis.fetch;
  withLog({
    'dbg-com': [
      entry(1, 'POST', 'preview', '/dbg-de/one', 'BenP@adobe.com'),
      entry(2, 'POST', 'preview', '/dbg-de/two', 'anna@example.com'),
    ],
  });
  try {
    const body = await (await call(env(), '/api/import/audit?since=24h&user=benp')).json();
    assert.deepEqual(body.items.map((i) => i.path), ['/dbg-de/one']);
  } finally {
    globalThis.fetch = real;
  }
});
