/* order 104: the status probes (cron, every 5 minutes) and GET /api/status */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import {
  CHECKS, EVERY_MINUTES, shouldProbe, percentile, cleanReason, summarizeStatus, runStatusProbes, statusApi,
} from '../tools/workers/dbg-edge/src/status.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const calls = [];
  const st = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => st(sql, a),
    all: async () => { calls.push(sql); return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; },
    first: async () => { calls.push(sql); const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { calls.push(sql); db.prepare(sql).run(...args); return { success: true, meta: {} }; },
  });
  return {
    prepare: (sql) => st(sql),
    batch: async (list) => { calls.push(`batch(${list.length})`); return Promise.all(list.map((s) => (/^\s*select/i.test(s.sql) ? s.all() : s.run()))); },
    exec: async (sql) => { calls.push('exec'); db.exec(sql); },
    sql: db,
    calls,
  };
}

test('the checks, every 5 minutes on the existing cron', () => {
  assert.equal(EVERY_MINUTES, 5);
  assert.deepEqual(CHECKS.map((c) => c.id), [
    'pages-dbg', 'pages-eurex', 'pages-eurex-de', 'news-eurex-circulars', 'news-eurex-circulars-de', 'news-eurex-news', 'news-dbg-press', 'news-dbg-ad-hoc',
    'news-dbg-voting-rights', 'news-dbg-regulatory', 'quotes-eurex', 'database', 'graphql', 'darksite-copies',
  ]);
  CHECKS.forEach((c) => assert.ok(c.name && !/https?:|token|key/i.test(c.name), c.id));
  assert.equal(shouldProbe(new Date('2026-12-01T10:05:00Z')), true);
  assert.equal(shouldProbe(new Date('2026-12-01T10:07:00Z')), false);
});

test('percentile and cleanReason', () => {
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([10, 20, 30, 40], 50), 20);
  assert.equal(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 95), 100);
  assert.equal(cleanReason(new Error('upstream did not answer within 4000 ms: https://www.eurex.com/ex-en/x?token=abc')), 'upstream did not answer within 4000 ms: …');
  assert.equal(cleanReason('x'.repeat(300)).length, 120);
  assert.equal(cleanReason({ status: 503 }), 'HTTP 503');
});

test('summarizeStatus: per check up now, uptime over 24 h, p50/p95, last failure; older rows ignored', () => {
  const now = Date.parse('2026-12-02T10:00:00Z');
  const at = (minAgo) => now - minAgo * 60000;
  const rows = [
    { check_id: 'pages-dbg', at: at(20), ok: 1, ms: 100, reason: null },
    { check_id: 'pages-dbg', at: at(15), ok: 0, ms: 5000, reason: 'timeout after 5000 ms' },
    { check_id: 'pages-dbg', at: at(10), ok: 1, ms: 120, reason: null },
    { check_id: 'pages-dbg', at: at(5), ok: 1, ms: 140, reason: null },
    { check_id: 'pages-dbg', at: at(60 * 25), ok: 0, ms: 1, reason: 'too old' },
    { check_id: 'graphql', at: at(5), ok: 0, ms: 2, reason: 'no data' },
  ];
  const s = summarizeStatus(rows, now);
  assert.equal(s.checkedAt, new Date(at(5)).toISOString());
  assert.equal(s.fresh, true);
  const pages = s.checks.find((c) => c.id === 'pages-dbg');
  assert.deepEqual({ ...pages, name: undefined }, {
    id: 'pages-dbg', name: undefined, up: true, uptime24h: 75, runs24h: 4, p50Ms: 120, p95Ms: 5000, lastRunAt: new Date(at(5)).toISOString(), lastFailure: { at: new Date(at(15)).toISOString(), reason: 'timeout after 5000 ms' }, recentRuns: [true, true, false, true],
  });
  assert.equal(s.checks.find((c) => c.id === 'graphql').up, false);
  const never = s.checks.find((c) => c.id === 'database');
  assert.deepEqual([never.up, never.uptime24h, never.runs24h, never.lastFailure], [null, null, 0, null], 'no runs yet: unknown, not down');
  assert.equal(summarizeStatus(rows, now + 60 * 60000).fresh, false, 'no run for 15 minutes: not fresh');
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
function upstreams({ down = [] } = {}) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, method: init.method || 'GET' });
    const host = new URL(url).host;
    if (down.some((d) => url.includes(d))) return new Response('', { status: 503 });
    if (host.endsWith('aem.live')) return new Response('', { status: 200 });
    if (url.includes('/find/circulars')) return new Response(fixture('eurex-circulars.html'));
    if (url.includes('/ressourcen/rundschreiben')) return new Response(fixture('eurex-circulars-de.html'));
    if (url.includes('/news-center/news')) return new Response(fixture('eurex-news.html'));
    if (url.includes('media-releases') || url.includes('press-releases')) return new Response(fixture('dbg-press-en.html'));
    if (url.includes('ad-hoc')) return new Response(fixture('dbg-ad-hoc-en.html'));
    if (url.includes('notifications-of-major-holdings')) return new Response(fixture('dbg-voting-rights-en.html'));
    if (url.includes('other-regulatory')) return new Response(fixture('dbg-regulatory-en.html'));
    if (url.includes('fullOrderBook')) return new Response(fixture('eurex-fdax-fullorderbook.html'));
    if (url.includes('overallstatistics')) return Response.json(JSON.parse(fixture('eurex-fdax-overallstatistics.json')));
    return new Response('', { status: 404 });
  };
  return calls;
}
const env = () => {
  const IMPORTS = d1();
  IMPORTS.sql.exec(`CREATE TABLE IF NOT EXISTS darksite_copies (brand TEXT NOT NULL, lang TEXT NOT NULL, title TEXT, body TEXT, logo TEXT, source TEXT, fetched_at TEXT, PRIMARY KEY (brand, lang));
    INSERT INTO darksite_copies VALUES ('dbg','de','T','<p>x</p>','','live','${new Date(Date.now() - 10 * 60000).toISOString()}');`);
  return {
    ORIGINS, IMPORTS, INSTRUMENTS: d1(),
  };
};

test('runStatusProbes: every check once, its result and latency; one batched write that also prunes to 24 h', async () => {
  const e = env();
  const calls = upstreams({ down: ['notifications-of-major-holdings'] });
  e.IMPORTS.sql.prepare('INSERT INTO status_checks (check_id, at, ok, ms, reason) VALUES (?, ?, ?, ?, ?)').run('pages-dbg', Date.now() - 25 * 3600000, 1, 1, null);
  const before = e.IMPORTS.calls.length;
  const result = await runStatusProbes(e, new Date());
  assert.equal(result.length, CHECKS.length);
  const by = Object.fromEntries(result.map((r) => [r.id, r]));
  assert.equal(by['pages-dbg'].ok, true);
  assert.equal(by['news-dbg-voting-rights'].ok, false);
  assert.equal(by['news-dbg-voting-rights'].reason, 'HTTP 503');
  assert.equal(by['news-eurex-circulars'].ok, true, 'the list parses');
  assert.equal(by['news-eurex-circulars-de'].ok, true, 'the German list parses (order 151)');
  assert.equal(by['pages-eurex-de'].ok, true);
  assert.ok(calls.some((c) => c.method === 'HEAD' && c.url.endsWith('dbg-eurex--moved-permanently.aem.live/ex-de')), 'the German Eurex home by HEAD');
  assert.ok(calls.some((c) => c.url === 'https://www.eurex.com/ex-de/ressourcen/rundschreiben'), 'www\'s German circulars list');
  assert.equal(by['quotes-eurex'].ok, true);
  assert.equal(by.graphql.ok, true);
  assert.equal(by.database.ok, true);
  assert.equal(by['darksite-copies'].ok, true);
  const rows = e.IMPORTS.sql.prepare('SELECT check_id, ok FROM status_checks ORDER BY check_id').all();
  assert.equal(rows.length, CHECKS.length, 'the 25-hour-old row was pruned');
  const writes = e.IMPORTS.calls.slice(before).filter((c) => /^batch|INSERT|DELETE/i.test(c));
  assert.equal(writes.filter((c) => c.startsWith('batch')).length, 1, 'one batch for insert and prune');
  const pages = calls.filter((c) => c.url.includes('aem.live'));
  assert.ok(pages.every((c) => c.method === 'HEAD'));
  assert.ok(calls.length <= 14, `${calls.length} subrequests to upstreams (15 with the D1 write)`);
});

test('runStatusProbes: a check that hangs ends at its timeout and counts as down', async () => {
  const e = env();
  upstreams();
  const slow = globalThis.fetch;
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('/find/circulars')) return new Promise((r, reject) => { init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))); });
    return slow(req, init);
  };
  const result = await runStatusProbes(e, new Date(), { timeoutMs: 50 });
  const c = result.find((r) => r.id === 'news-eurex-circulars');
  assert.equal(c.ok, false);
  assert.match(c.reason, /timeout after 50 ms/);
});

test('the cron runs the probes every 5 minutes; GET /api/status answers them, cached 30 s, nothing internal', async () => {
  const e = env();
  const calls = upstreams();
  const cron = async (at) => {
    const waits = [];
    await worker.scheduled({ scheduledTime: Date.parse(at), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  };
  await cron('2026-12-01T10:03:00Z');
  assert.equal(calls.filter((c) => c.url.includes('aem.live') && c.method === 'HEAD').length, 0, 'not a probe minute');
  await cron(new Date(Math.floor(Date.now() / 300000) * 300000).toISOString());
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/status'), e, { waitUntil: () => {} });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /max-age=30/);
  const body = await res.json();
  assert.equal(body.checks.length, CHECKS.length);
  assert.equal(body.everyMinutes, 5);
  assert.ok(body.checks.every((c) => c.runs24h === 1 && c.up === true), JSON.stringify(body.checks.filter((c) => !c.up)));
  assert.deepEqual(Object.keys(body.darksite).sort(), ['dbg', 'eurex']);
  const text = JSON.stringify(body);
  assert.doesNotMatch(text, /https?:\/\/|aem\.live|token|@|\bby\b/i, 'no URLs, hosts, tokens or people');
});

test('statusApi without the database: 503', async () => {
  await assert.rejects(statusApi({ ORIGINS }), (err) => err.status === 503);
});
