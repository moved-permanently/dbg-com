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
