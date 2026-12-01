/* order 87: the dark site follows what is published (aem.live), and stays out of search and indexes */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { isDarksitePath, resetDarksite } from '../tools/workers/dbg-edge/src/darksite.js';

const LIVE_SHEET = 'https://main--dbg-com--moved-permanently.aem.live/darksite.json';

function d1() {
  const db = new DatabaseSync(':memory:');
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true, meta: {} }; },
  });
  return {
    prepare: (sql) => statement(sql), batch: async (l) => Promise.all(l.map((s) => s.all())), exec: async (sql) => { db.exec(sql); }, sql: db,
  };
}
const env = () => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  IMPORT_TOKEN: 'import-token',
  DARKSITE_SHEET: LIVE_SHEET,
  DARKSITE_CLOCK: () => Date.parse('2027-01-05T09:00:00Z'),
});

test('wrangler.toml: the Worker reads the published /darksite sheet (aem.live), so switching needs publish rights', () => {
  const toml = readFileSync(new URL('../tools/workers/dbg-edge/wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /^DARKSITE_SHEET = "https:\/\/main--dbg-com--moved-permanently\.aem\.live\/darksite\.json"$/m);
  assert.doesNotMatch(toml, /^DARKSITE_SHEET = .*aem\.page/m);
});

test('the cron copies only the published dark-site pages (aem.live), never the preview', async () => {
  resetDarksite();
  const e = env();
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    if (url.includes('.aem.page/')) return new Response('<div><h1>Nur in der Vorschau</h1></div>');
    if (/aem\.live\/(dbg-de|dbg-en)\/darksite\.plain\.html/.test(url)) return new Response('<div><h1>Veröffentlicht</h1></div>');
    if (/\/icons\//.test(url)) return new Response('<svg></svg>');
    return new Response('', { status: 404 }); // the Eurex dark site is not published
  };
  const waits = [];
  await worker.scheduled({ scheduledTime: e.DARKSITE_CLOCK(), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.ok(!calls.some((c) => c.includes('.aem.page/') && c.includes('darksite')), 'no preview read for the copies');
  const rows = e.IMPORTS.sql.prepare('SELECT brand, lang, source, body FROM darksite_copies ORDER BY brand, lang').all();
  assert.deepEqual(rows.map((r) => `${r.brand}-${r.lang}-${r.source}`), ['dbg-de-live', 'dbg-en-live'], 'no copy of an unpublished page');
  assert.ok(rows.every((r) => !r.body.includes('Vorschau')));
});

test('GET /api/darksite names no sheet URL', async () => {
  resetDarksite();
  const e = env();
  globalThis.fetch = async () => new Response('', { status: 404 });
  const body = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/darksite'), e, { waitUntil: () => {} })).json();
  assert.equal('sheet' in body, false);
  assert.doesNotMatch(JSON.stringify(body), /darksite\.json/);
});

test('isDarksitePath: the dark-site pages of both brands, nothing else', () => {
  ['/dbg-de/darksite', '/dbg-en/darksite', '/ex-en/darksite', '/darksite'].forEach((p) => assert.equal(isDarksitePath(p), true, p));
  ['/dbg-de/darksite-info', '/dbg-de/media', '/dbg-de/darksite/x', ''].forEach((p) => assert.equal(isDarksitePath(p), false, p));
});

test('the site search index (/api/search-index.json) leaves the dark-site pages out', async () => {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    const rows = url.includes('dbg-eurex') ? [{ path: '/ex-en/markets', title: 'Markets' }, { path: '/ex-en/darksite', title: 'Important notice' }]
      : [{ path: '/dbg-de/media', title: 'Media' }, { path: '/dbg-de/darksite', title: 'Wichtiger Hinweis' }, { path: '/dbg-en/darksite', title: 'Important notice' }];
    return Response.json({ data: rows });
  };
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/search-index.json'), env(), { waitUntil: () => {} });
  const { items } = await res.json();
  assert.deepEqual(items.map((i) => new URL(i.url).pathname).sort(), ['/dbg-de/media', '/ex-en/markets']);
});

test('helix-query.yaml: the dark-site pages are excluded from the query index of both brands', () => {
  const yaml = readFileSync(new URL('../helix-query.yaml', import.meta.url), 'utf8');
  assert.match(yaml, /^\s+- '\/\*\*\/darksite'$/m);
});
