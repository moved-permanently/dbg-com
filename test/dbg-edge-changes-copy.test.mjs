/* order 142: /api/changes from a ready copy the cron keeps in D1 (a cold request read both admin logs: 0.5 to 2 s); the live read only when the copy is missing, too old or does not reach back far enough */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  COPY_MAX_AGE_S, refreshPlan, mergeCopy, copyAnswer,
} from '../tools/workers/dbg-edge/src/changes-copy.js';
import { etagFor } from '../tools/workers/dbg-edge/src/api/conditional.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const HOUR = 3600000;
const NOW = Date.parse('2026-12-02T09:38:20Z');
const entry = (brand, path, at, action = 'publish') => ({
  brand, action, path, url: `https://${brand === 'dbg' ? 'deutsche-boerse' : 'eurex'}.goeslive.today${path}`, lang: /-(de|en)(\/|$)/.exec(path)?.[1] ?? null, at,
});

test('refreshPlan: a full read of the window (from the hour 24 h ago) without a copy, when it is 10 minutes old, every hour, or truncated; else from 2 minutes before the last read', () => {
  const windowStart = Math.floor((NOW - 24 * HOUR) / HOUR) * HOUR;
  assert.deepEqual(refreshPlan(null, NOW), { full: true, from: windowStart });
  const copy = { fromMs: windowStart, readAt: NOW - 60000, fullAt: NOW - 20 * 60000, items: [], truncated: false };
  assert.deepEqual(refreshPlan(copy, NOW), { full: false, from: NOW - 60000 - 120000 });
  assert.equal(refreshPlan({ ...copy, readAt: NOW - 11 * 60000 }, NOW).full, true, 'missed runs: read it all again');
  assert.equal(refreshPlan({ ...copy, fullAt: NOW - HOUR - 1 }, NOW).full, true, 'once an hour in full, so a gap heals');
  assert.equal(refreshPlan({ ...copy, truncated: true }, NOW).full, true);
});

test('mergeCopy: the new entries added once (the overlap is not doubled), older than the window dropped, newest first', () => {
  const fromMs = Date.parse('2026-12-01T09:00:00Z');
  const old = {
    fromMs: Date.parse('2026-12-01T08:00:00Z'),
    readAt: NOW - 60000,
    fullAt: NOW - 600000,
    truncated: false,
    items: [entry('dbg', '/dbg-de/a', '2026-12-02T09:36:00.000Z'), entry('dbg', '/dbg-de/gone', '2026-12-01T08:30:00.000Z')],
  };
  const fresh = { items: [entry('dbg', '/dbg-de/a', '2026-12-02T09:36:00.000Z'), entry('dbg', '/dbg-de/b', '2026-12-02T09:38:00.000Z', 'unpublish')], truncated: false };
  const next = mergeCopy(old, fresh, { now: NOW, fromMs, full: false });
  assert.deepEqual(next.items.map((e) => [e.path, e.action]), [['/dbg-de/b', 'unpublish'], ['/dbg-de/a', 'publish']]);
  assert.deepEqual([next.fromMs, next.readAt, next.fullAt, next.truncated], [fromMs, NOW, old.fullAt, false]);
  const full = mergeCopy(old, fresh, { now: NOW, fromMs, full: true });
  assert.deepEqual([full.items.length, full.fullAt], [2, NOW], 'a full read replaces the entries');
  assert.equal(mergeCopy(null, { items: [], truncated: true }, { now: NOW, fromMs, full: true }).truncated, true);
});

const copies = (age = 30) => ({
  'dbg-com': {
    fromMs: Date.parse('2026-12-01T09:00:00Z'), readAt: NOW - age * 1000, fullAt: NOW - 600000, truncated: false, items: [entry('dbg', '/dbg-de/a', '2026-12-02T09:36:00.000Z')],
  },
  'dbg-eurex': {
    fromMs: Date.parse('2026-12-01T09:00:00Z'), readAt: NOW - age * 1000 - 5000, fullAt: NOW - 600000, truncated: false, items: [entry('eurex', '/ex-en/x', '2026-12-02T09:30:00.000Z')],
  },
});
const query = (since, brands = ['dbg', 'eurex']) => ({ since: new Date(since).toISOString(), brands, lang: null });

test('copyAnswer: the copies of the sites asked, when each is at most COPY_MAX_AGE_S old and reaches back to since; else null (the live read)', () => {
  assert.equal(COPY_MAX_AGE_S, 180);
  const a = copyAnswer(copies(30), query(NOW - 24 * HOUR), NOW);
  assert.deepEqual(a.parts.map((p) => p.items.length), [1, 1]);
  assert.deepEqual([a.ageSeconds, a.readAt], [35, NOW - 35000], 'the older copy counts');
  assert.equal(copyAnswer(copies(200), query(NOW - 24 * HOUR), NOW), null, 'too old');
  assert.equal(copyAnswer(copies(30), query(Date.parse('2026-12-01T08:59:00Z')), NOW), null, 'since before the copy\'s window');
  const onlyGroup = { 'dbg-com': copies(30)['dbg-com'] };
  assert.equal(copyAnswer(onlyGroup, query(NOW - HOUR), NOW), null, 'a site missing');
  assert.equal(copyAnswer(onlyGroup, query(NOW - HOUR, ['dbg']), NOW).parts.length, 1, 'brand=dbg needs the group\'s only');
  assert.equal(copyAnswer(copies(150), query(NOW - HOUR), NOW, 120), null, 'a tighter limit from the environment');
  assert.equal(copyAnswer(null, query(NOW - HOUR), NOW), null);
});

/** an IMPORTS D1 on node:sqlite, as Cloudflare D1 answers */
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => st(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), exec: async (sql) => db.exec(sql), db };
}
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const store = () => {
  const m = new Map();
  return { match: async (id) => m.get(String(id))?.clone(), put: async (id, res) => { m.set(String(id), res.clone()); } };
};
const logEntry = (iso, path, method = 'POST') => ({ timestamp: Date.parse(iso), method, route: 'live', path, user: 'editor@example.com', status: 200 });

function adminLog(bySite) {
  const asked = [];
  globalThis.fetch = async (req) => {
    const url = new URL(typeof req === 'string' ? req : req.url);
    if (url.hostname !== 'admin.hlx.page') return new Response('', { status: 404 });
    const site = url.pathname.split('/')[3];
    asked.push({ site, from: url.searchParams.get('from') });
    return Response.json({ entries: bySite[site] || [] });
  };
  return asked;
}
const env = (IMPORTS) => ({
  ORIGINS, LOG_KEY_COM: 'k1', LOG_KEY_EUREX: 'k2', IMPORTS, CHANGES_CACHE: store(),
});
const ctx = { waitUntil: () => {} };

test('the cron keeps the copy: a full read first, then from 2 minutes before the last read; only the feed\'s fields are stored', async () => {
  const IMPORTS = d1();
  const asked = adminLog({
    'dbg-com': [logEntry('2026-12-02T09:30:00Z', '/dbg-de/a')],
    'dbg-eurex': [logEntry('2026-12-02T09:31:00Z', '/ex-en/x')],
  });
  const t0 = Date.parse('2026-12-02T09:40:00Z');
  await worker.scheduled({ scheduledTime: t0 }, env(IMPORTS), { waitUntil: async (p) => p });
  const { refreshChangesCopy } = await import('../tools/workers/dbg-edge/src/changes-copy.js');
  await refreshChangesCopy(env(IMPORTS), t0);
  const firsts = asked.filter((a) => a.from === '2026-12-01T09:00:00.000Z');
  assert.ok(firsts.length >= 2, 'both sites in full');
  await refreshChangesCopy(env(IMPORTS), t0 + 60000);
  assert.ok(asked.some((a) => a.from === new Date(t0 - 120000).toISOString()), 'then from 2 minutes before the last read');
  const rows = IMPORTS.db.prepare('SELECT site, body FROM changes_copy ORDER BY site').all();
  assert.deepEqual(rows.map((r) => r.site), ['dbg-com', 'dbg-eurex']);
  rows.forEach((r) => assert.doesNotMatch(r.body, /@|editor|user/));
});

test('GET /api/changes and .atom from the copy: no admin log read, meta.ageSeconds (JSON) and x-changes-age (both); a copy too old: the live read', async () => {
  const IMPORTS = d1();
  const t0 = Date.now();
  const asked = adminLog({ 'dbg-com': [logEntry(new Date(t0 - 600000).toISOString(), '/dbg-de/a')], 'dbg-eurex': [] });
  const { refreshChangesCopy } = await import('../tools/workers/dbg-edge/src/changes-copy.js');
  await refreshChangesCopy(env(IMPORTS), t0);
  asked.length = 0;
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/changes'), env(IMPORTS), ctx);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => i.path), ['/dbg-de/a']);
  assert.ok(Number.isInteger(body.meta.ageSeconds) && body.meta.ageSeconds >= 0 && body.meta.ageSeconds < 5);
  assert.equal(res.headers.get('x-changes-age'), String(body.meta.ageSeconds));
  assert.deepEqual(Object.keys(body.items[0]).sort(), ['action', 'at', 'brand', 'lang', 'path', 'type', 'url'], 'the fields as they are (type: order 167b)');
  const atom = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/changes.atom'), env(IMPORTS), ctx);
  assert.match(await atom.text(), /\/dbg-de\/a/);
  assert.match(atom.headers.get('x-changes-age'), /^\d+$/);
  assert.equal(asked.length, 0, 'answered from the copy');
  IMPORTS.db.prepare('UPDATE changes_copy SET body = json_set(body, \'$.readAt\', ?)').run(t0 - 10 * 60000);
  const live = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/changes'), env(IMPORTS), ctx);
  assert.equal(live.status, 200);
  assert.equal(asked.length, 2, 'a copy older than the limit: both logs read live');
  assert.equal((await live.json()).meta.ageSeconds, 0);
});

test('without D1, or before the first cron run (no table yet), the live read as before; reads never create the table', async () => {
  const IMPORTS = d1();
  const asked = adminLog({ 'dbg-com': [], 'dbg-eurex': [] });
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/changes'), env(IMPORTS), ctx);
  assert.equal(res.status, 200);
  assert.equal(asked.length, 2);
  assert.equal(IMPORTS.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'changes_copy'").get().n, 0);
  const none = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/changes'), { ...env(null), IMPORTS: undefined }, ctx);
  assert.equal(none.status, 200);
});

test('the ETag leaves out meta.ageSeconds (the same entries a few seconds later are the same representation); the OpenAPI names it', async () => {
  const a = JSON.stringify({ since: 'x', items: [], meta: { source: 's', asOf: '1', ageSeconds: 3, tookMs: 2 } });
  const b = JSON.stringify({ since: 'y', items: [], meta: { source: 's', asOf: '2', ageSeconds: 61, tookMs: 9 } });
  assert.equal(await etagFor(a), await etagFor(b));
  assert.ok(OPENAPI.components.schemas.Meta.properties.ageSeconds);
  assert.ok(!OPENAPI.components.schemas.Meta.required.includes('ageSeconds'));
});
