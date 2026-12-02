/* order 129: GET /api/darksite answered 644 ms (round 14): its reads in parallel, no table set-up on reads, a 30 s answer cache */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { resetDarksite } from '../tools/workers/dbg-edge/src/darksite.js';

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const SHEET = 'https://main--dbg-com--moved-permanently.aem.live/darksite.json';
const DELAY = 40;
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** a D1 that takes DELAY ms a statement and records them */
function slowD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE darksite_switch (brand TEXT PRIMARY KEY, on_since TEXT, by TEXT, note TEXT);
    CREATE TABLE darksite_copies (brand TEXT, lang TEXT, title TEXT, body TEXT, logo TEXT, source TEXT, fetched_at TEXT, PRIMARY KEY (brand, lang));
    INSERT INTO darksite_copies VALUES ('dbg', 'de', 'Wartung', '<p>x</p>', '', 'https://x', '2026-12-02T03:00:00Z');`);
  const statements = [];
  const prepare = (sql) => {
    const st = (args) => ({
      all: async () => { statements.push(sql); await sleep(DELAY); return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; },
      first: async () => { statements.push(sql); await sleep(DELAY); const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
      run: async () => { statements.push(sql); await sleep(DELAY); db.prepare(sql).run(...args); return { success: true }; },
    });
    return { bind: (...args) => st(args), ...st([]) };
  };
  return {
    prepare, statements, exec: async (sql) => { statements.push(sql); await sleep(DELAY); db.exec(sql); }, batch: async (list) => Promise.all(list.map((s) => s.run())),
  };
}
const store = () => {
  const m = new Map();
  return {
    match: async (id) => m.get(String(id))?.clone(),
    put: async (id, res) => { m.set(String(id), res.clone()); },
    delete: async (id) => m.delete(String(id)),
    size: () => m.size,
  };
};

test('GET /api/darksite: the sheet and both queries at once, no CREATE TABLE on a read, cacheable 30 s', async () => {
  resetDarksite();
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.startsWith(SHEET)) { await sleep(DELAY); return Response.json({ data: [] }); }
    return new Response('', { status: 404 });
  };
  const IMPORTS = slowD1();
  const env = {
    ORIGINS, IMPORTS, DARKSITE_SHEET: SHEET, DARKSITE_API_CACHE: store(),
  };
  const started = Date.now();
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/darksite'), env, { waitUntil: () => {} });
  const ms = Date.now() - started;
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.copies.length, 1);
  assert.ok(!IMPORTS.statements.some((s) => /CREATE TABLE/i.test(s)), 'no table set-up on a read');
  assert.ok(ms < DELAY * 2.5, `the reads at once: ${ms} ms for three reads of ${DELAY} ms`);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=30');
  const before = IMPORTS.statements.length;
  const again = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/darksite'), env, { waitUntil: () => {} });
  assert.equal(again.status, 200);
  assert.equal(IMPORTS.statements.length, before, 'the second answer from the cache, without D1');
});

test('GET /api/darksite with no tables yet: off, no copies, no error; the switch clears the cached answer', async () => {
  resetDarksite();
  globalThis.fetch = async () => Response.json({ data: [] });
  const db = new DatabaseSync(':memory:');
  const IMPORTS = {
    prepare: (sql) => ({ bind: (...a) => ({ all: async () => ({ results: db.prepare(sql).all(...a) }), run: async () => { db.prepare(sql).run(...a); return {}; }, first: async () => db.prepare(sql).get(...a) ?? null }) }),
    exec: async (sql) => db.exec(sql),
  };
  const cache = store();
  const env = {
    ORIGINS, IMPORTS, DARKSITE_SHEET: SHEET, DARKSITE_API_CACHE: cache, DARKSITE_TOKEN: 't',
  };
  const body = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/darksite'), env, { waitUntil: () => {} })).json();
  assert.deepEqual([body.brands.dbg.on, body.copies], [false, []]);
  assert.equal(cache.size(), 1);
  const sw = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/darksite/switch?brand=dbg', { method: 'POST', headers: { authorization: 'Bearer t' } }), env, { waitUntil: () => {} });
  assert.equal(sw.status, 200);
  assert.equal(cache.size(), 0, 'the switch removes the cached answer');
  const after = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/darksite'), env, { waitUntil: () => {} })).json();
  assert.equal(after.brands.dbg.on, true, 'the new state at once');
});
