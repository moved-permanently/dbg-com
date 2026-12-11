/* order 161: the one-minute runner handles 300+ plans: a per-minute budget, the longest-due first, the rest next minute; the generic connector plan run; one cron run over 320 harmless test plans (noop target) counted in subrequests */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  pickPlans, RUNNER, runPlans, planList,
} from '../tools/workers/dbg-edge/src/plans.js';

const MIN = 60000;
const T0 = Date.parse('2026-12-03T06:00:00Z');
const testPlan = (n, every = '15m') => ({
  plan: `Testdaten ${n}`, number: n, connector: 'csv', target: 'noop', mapping: [], source: { kind: 'url', url: 'https://main--dbg-com--moved-permanently.aem.live/testdata/import-plans-testdaten.csv' }, feed: 'connector', every, everyMs: 15 * MIN, active: true, error: null,
});

test('pickPlans: at most perMinute due plans, the longest due first (never run: by number); the rest wait; inactive, invalid and running ones never', () => {
  const plans = Array.from({ length: 320 }, (_, i) => testPlan(9001 + i));
  plans.push({ ...testPlan(1), active: false }, { ...testPlan(2), error: 'bad' });
  const last = new Map([
    ['Testdaten 9300', { at: new Date(T0 - 40 * MIN).toISOString(), ok: 1 }],
    ['Testdaten 9301', { at: new Date(T0 - 20 * MIN).toISOString(), ok: 1 }],
    ['Testdaten 9302', { at: new Date(T0 - 1 * MIN).toISOString(), ok: null }],
  ]);
  const p = pickPlans(plans, last, T0, { perMinute: 25 });
  assert.equal(p.run.length, 25);
  assert.deepEqual(p.run.slice(0, 3).map((x) => x.plan), ['Testdaten 9300', 'Testdaten 9301', 'Testdaten 9001'], 'due longest first, then by number');
  assert.equal(p.due, 319, 'all but the running one');
  assert.equal(p.waiting, 294);
  assert.equal(p.longestDueMs, 25 * MIN, '9300 is due since 25 minutes');
  assert.equal(RUNNER.perMinute, 25);
  assert.ok(RUNNER.budgetMs <= 45000);
});

test('pickPlans over two simulated hours: 320 plans every 15 minutes; the first wave in 13 minutes, then no due plan waits longer than 2 minutes', () => {
  const plans = Array.from({ length: 320 }, (_, i) => testPlan(9001 + i));
  const last = new Map();
  let worst = 0;
  let worstAfterWave = 0;
  let firstWaveDone = null;
  for (let m = 0; m < 120; m += 1) {
    const now = T0 + m * MIN;
    const p = pickPlans(plans, last, now, { perMinute: 25 });
    assert.ok(p.run.length <= 25);
    worst = Math.max(worst, p.longestDueMs);
    if (firstWaveDone !== null && m > firstWaveDone + 15) worstAfterWave = Math.max(worstAfterWave, p.longestDueMs);
    p.run.forEach((plan) => last.set(plan.plan, { at: new Date(now).toISOString(), ok: 1 }));
    if (firstWaveDone === null && last.size === 320) firstWaveDone = m;
  }
  assert.equal(firstWaveDone, 12, 'minutes 0 to 12: 13 runs of at most 25');
  assert.ok(worstAfterWave <= 2 * MIN, `${worstAfterWave / MIN} minutes`);
  assert.ok(worst <= 13 * MIN);
});

/* a D1 stand-in on node:sqlite that counts its calls (each call or batch is one subrequest) */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE plan_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT NOT NULL, feed TEXT NOT NULL,
    at TEXT NOT NULL, ok INTEGER, ms INTEGER, summary TEXT, error TEXT);
    CREATE TABLE runs (id INTEGER PRIMARY KEY AUTOINCREMENT, feed TEXT NOT NULL, path TEXT, url TEXT, title TEXT,
    ok INTEGER NOT NULL, steps TEXT NOT NULL, total_ms INTEGER, at TEXT NOT NULL, by TEXT, indexed_ms INTEGER);`);
  const counter = { calls: 0 };
  const st = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => st(sql, a),
    all: async () => { counter.calls += 1; return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; },
    first: async () => { counter.calls += 1; const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { counter.calls += 1; const r = db.prepare(sql).run(...args); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return {
    db,
    counter,
    prepare: (sql) => st(sql),
    exec: async (sql) => { counter.calls += 1; db.exec(sql); },
    batch: async (list) => {
      counter.calls += 1;
      return list.map((s) => {
        if (/^\s*select/i.test(s.sql)) return { results: db.prepare(s.sql).all(...s.args).map((r) => ({ ...r })) };
        const r = db.prepare(s.sql).run(...s.args);
        return { success: true, meta: { last_row_id: Number(r.lastInsertRowid) } };
      });
    },
  };
}

const CSV = 'NAME;WERT\r\nTestdaten Alpha;1\r\nTestdaten Börse®;2\r\n';
function upstream(rows) {
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    if (url.includes('/import-plans.json')) return Response.json({ data: rows });
    if (url.endsWith('/testdata/import-plans-testdaten.csv')) return new Response(CSV, { headers: { 'content-type': 'text/csv' } });
    return new Response('', { status: 404 });
  };
  return calls;
}
const sheetRow = (n) => ({
  plan: `Testdaten ${n}`, number: String(n), connector: 'csv', target: 'noop', columns: '', source: 'https://main--dbg-com--moved-permanently.aem.live/testdata/import-plans-testdaten.csv', every: '15m', active: 'yes',
});

test('runPlans over 320 test plans: 25 run in one minute, each read and counted (2 rows), nothing written beyond the plan runs; the minute\'s figures kept; the next minute takes the next 25', async () => {
  const IMPORTS = d1();
  const calls = upstream(Array.from({ length: 320 }, (_, i) => sheetRow(9001 + i)));
  const env = { IMPORTS };
  const done = await runPlans(env, new Date(T0));
  assert.equal(done.length, 25);
  assert.ok(done.every((r) => r.ok && r.summary.checked === 2), JSON.stringify(done[0]).slice(0, 300));
  assert.deepEqual(done[0].steps.map((s) => s.step), ['source', 'read', 'map', 'write']);
  assert.equal(done[0].steps[1].encoding, 'utf-8');
  const fetches = calls.length;
  assert.equal(fetches, 1 + 25, 'the sheet once, each plan\'s file once');
  const d1Calls = IMPORTS.counter.calls;
  assert.ok(d1Calls <= 4 + 25 * 2, `${d1Calls} D1 calls`);
  assert.equal(IMPORTS.db.prepare('SELECT count(*) AS n FROM runs').get().n, 0, 'noop runs stay out of the import list');
  const list = await planList(env, new Date(T0 + 30000));
  assert.equal(list.items.length, 320);
  assert.equal(list.runner.length, 1);
  assert.deepEqual(Object.keys(list.runner[0]).sort(), ['active', 'at', 'due', 'invalid', 'longestDueMs', 'ms', 'plans', 'ran', 'subrequests', 'waiting']);
  assert.deepEqual([list.runner[0].plans, list.runner[0].active, list.runner[0].invalid], [320, 320, 0], 'the sheet\'s rows as read that minute');
  assert.deepEqual([list.runner[0].ran, list.runner[0].due, list.runner[0].waiting], [25, 320, 295]);
  assert.equal(list.runner[0].subrequests, fetches + d1Calls, 'the run\'s fetches and D1 calls, its own figures write included');
  const second = await runPlans(env, new Date(T0 + MIN));
  assert.equal(second.length, 25);
  assert.equal(new Set([...done, ...second].map((r) => r.plan)).size, 50, 'no plan twice');
});

test('runPlans: a plan already claimed by a slower minute is not run again by the next one', async () => {
  const IMPORTS = d1();
  upstream([sheetRow(9001)]);
  IMPORTS.db.prepare('INSERT INTO plan_runs (plan, feed, at) VALUES (?, ?, ?)').run('Testdaten 9001', 'connector', new Date(T0 - 30000).toISOString());
  const done = await runPlans({ IMPORTS }, new Date(T0));
  assert.deepEqual(done, [], 'running: claimed half a minute ago');
});

test('importPlansStatus (public, in /api/status): the connectors and targets registered and the last minutes in counts only, no plan names or sources', async () => {
  const { importPlansStatus } = await import('../tools/workers/dbg-edge/src/plans.js');
  const IMPORTS = d1();
  upstream(Array.from({ length: 30 }, (_, i) => sheetRow(9001 + i)));
  await runPlans({ IMPORTS }, new Date(T0));
  const s = await importPlansStatus({ IMPORTS });
  // order 162 built xls and pdf-as-is (import/formats.js)
  assert.deepEqual(s.connectors, [{ name: 'csv', ready: true }, { name: 'xls', ready: true }, { name: 'zip-csv', ready: true }, { name: 'pdf-as-is', ready: true }, { name: 'www-announcements', ready: true }, { name: 'eurex-circulars', ready: true }, { name: 'eurex-trading-report', ready: true }]);
  assert.ok(s.targets.includes('eurex-products') && s.targets.includes('noop'));
  assert.equal(s.minutes.length, 1);
  assert.deepEqual([s.minutes[0].plans, s.minutes[0].ran], [30, 25]);
  assert.doesNotMatch(JSON.stringify(s), /Testdaten|aem\.live|https?:/);
  // order 203b: whether each site's publish key is there (never the key)
  assert.deepEqual(await importPlansStatus({}), {
    connectors: s.connectors, targets: s.targets, minutes: [], publishKeys: { 'dbg-com': false, 'dbg-eurex': false },
  });
});
