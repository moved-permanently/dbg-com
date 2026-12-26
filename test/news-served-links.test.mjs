/* order 203d: /api/news joins the links to our copies (showcaseUrl, link) when an answer is
   served, not only when www's list is read: a cached, stale or D1-copied list links a copy
   published after it was read. The links come from the query indexes plus the import plans' own
   record of what they published, read together at most once a minute per Worker instance (one D1
   query, no www read). The answer keeps its meta (asOf: when www was read). Invented items. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  planCopyIndex, relinkNews, servedShowcase, SHOWCASE_MEMO_MS,
} from '../tools/workers/dbg-edge/src/api/news.js';
import { cachedNews } from '../tools/workers/dbg-edge/src/api/news-cache.js';

const HOSTS = { dbg: 'deutsche-boerse.goeslive.today', eurex: 'eurex.goeslive.today' };
const C1 = 'https://www.eurex.com/ex-en/find/circulars/circular-1001';
const C2 = 'https://www.eurex.com/ex-de/ressourcen/rundschreiben/circular-1002';
const P1 = 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/Test-2001';
const list = (items, meta = { asOf: '2026-12-04T11:30:59.000Z' }) => JSON.stringify({
  items, total: 300, more: true, meta,
});
const circ = (url, showcaseUrl = null) => ({
  source: 'eurex-circulars', title: 'Testrundschreiben', url, showcaseUrl, link: showcaseUrl || url,
});

test('planCopyIndex: the plans\' copied paths by brand, lower-cased; unknown brands ignored', () => {
  const idx = planCopyIndex([
    { brand: 'eurex', path: '/ex-en/find/circulars/Circular-1001' },
    { brand: 'dbg', path: '/dbg-en/x' },
    { brand: 'other', path: '/y' },
  ]);
  assert.deepEqual([...idx.eurex], ['/ex-en/find/circulars/circular-1001']);
  assert.deepEqual([...idx.dbg], ['/dbg-en/x']);
  assert.deepEqual(Object.keys(idx).sort(), ['dbg', 'eurex']);
  assert.deepEqual([...planCopyIndex([]).eurex], []);
  assert.deepEqual([...planCopyIndex(null).dbg], []);
});

test('relinkNews: a copy published after the read links at once; meta, total and more unchanged', () => {
  const text = list([circ(C1), circ(C2)]);
  const showcase = {
    index: { dbg: new Set(), eurex: new Set(['/ex-en/find/circulars/circular-1001']) },
    plans: planCopyIndex([{ brand: 'eurex', path: '/ex-de/ressourcen/rundschreiben/circular-1002' }]),
    hosts: HOSTS,
  };
  const out = JSON.parse(relinkNews(text, showcase));
  assert.deepEqual(out.items.map((i) => i.showcaseUrl), [
    'https://eurex.goeslive.today/ex-en/find/circulars/circular-1001',
    'https://eurex.goeslive.today/ex-de/ressourcen/rundschreiben/circular-1002',
  ], 'from the index, and from the plan\'s record before the index lists it');
  assert.deepEqual(out.items.map((i) => i.link), out.items.map((i) => i.showcaseUrl), 'circulars link our copy');
  assert.deepEqual(out.meta, { asOf: '2026-12-04T11:30:59.000Z' }, 'asOf stays www\'s read time');
  assert.equal(out.total, 300);
  assert.equal(out.more, true);
  assert.equal(out.items[0].url, C1, 'the www link stays');
});

test('relinkNews: a page gone from an index that answered loses its link; a brand whose index did not answer keeps what was served', () => {
  const text = list([
    circ(C1, 'https://eurex.goeslive.today/ex-en/find/circulars/circular-1001'),
    { source: 'dbg-press', title: 'Testmitteilung', url: P1, showcaseUrl: 'https://deutsche-boerse.goeslive.today/dbg-en/media/news-stories/press-releases/test-2001', link: P1 },
  ]);
  const eurexOnly = { index: { eurex: new Set() }, plans: planCopyIndex([]), hosts: HOSTS };
  const out = JSON.parse(relinkNews(text, eurexOnly));
  assert.equal(out.items[0].showcaseUrl, null, 'the Eurex index answered without it');
  assert.equal(out.items[0].link, C1);
  assert.equal(out.items[1].showcaseUrl, 'https://deutsche-boerse.goeslive.today/dbg-en/media/news-stories/press-releases/test-2001', 'no group index: kept');
  assert.equal(out.items[1].link, P1, 'a press release links www (only circulars link our copy)');
});

test('relinkNews: no lookup, no JSON list, feed items: unchanged', () => {
  const text = list([circ(C1, 'https://eurex.goeslive.today/ex-en/find/circulars/circular-1001')]);
  assert.equal(relinkNews(text, null), text);
  assert.equal(relinkNews('not json', { index: {}, plans: planCopyIndex([]), hosts: HOSTS }), 'not json');
  assert.equal(relinkNews('{"error":"x"}', { index: {}, plans: planCopyIndex([]), hosts: HOSTS }), '{"error":"x"}');
  const feed = { source: 'feeds', title: 'Testfeed', url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/x', showcaseUrl: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/x', link: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/x' };
  const out = JSON.parse(relinkNews(list([feed]), { index: { dbg: new Set(), eurex: new Set() }, plans: planCopyIndex([]), hosts: HOSTS }));
  assert.deepEqual(out.items[0], feed);
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE circular_pages (path TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE announcement_pages (path TEXT PRIMARY KEY, state TEXT NOT NULL, published TEXT)`);
  const queries = [];
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => { queries.push(sql); return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; },
    first: async () => { queries.push(sql); const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { queries.push(sql); db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), sql: db, queries };
}

test('servedShowcase: the query indexes and one D1 query, at most once a minute per instance', async () => {
  assert.equal(SHOWCASE_MEMO_MS, 60000);
  const db = d1();
  db.sql.exec(`INSERT INTO circular_pages VALUES ('/ex-de/ressourcen/rundschreiben/circular-1002', 'copied'), ('/ex-en/find/circulars/circular-9', 'failed');
    INSERT INTO announcement_pages VALUES ('/dbg-en/x', 'copied', '2026-12-04')`);
  const reads = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    reads.push(url);
    if (url.includes('dbg-eurex') && url.includes('query-index.json')) return Response.json({ data: [{ path: '/ex-en/find/circulars/circular-1001' }] });
    if (url.includes('query-index.json')) return Response.json({ data: [] });
    throw new Error(`no www read expected: ${url}`);
  };
  let now = Date.parse('2026-12-04T14:00:00Z');
  const env = { ORIGINS, IMPORTS: db, NEWS_CLOCK: () => now };
  const u = new URL('https://deutsche-boerse.goeslive.today/api/news?source=eurex-circulars&limit=300');
  const a = await servedShowcase(u, env);
  assert.ok(a.index.eurex.has('/ex-en/find/circulars/circular-1001'));
  assert.ok(a.plans.eurex.has('/ex-de/ressourcen/rundschreiben/circular-1002'));
  assert.ok(!a.plans.eurex.has('/ex-en/find/circulars/circular-9'), 'only copied pages');
  assert.ok(a.plans.dbg.has('/dbg-en/x'));
  assert.equal(a.hosts.eurex, 'eurex.goeslive.today');
  now += 59000;
  await servedShowcase(u, env);
  assert.equal(reads.length, 2, 'the two query indexes, once');
  assert.equal(db.queries.length, 1, 'one D1 query (no announcement dates)');
  now += 2000;
  await servedShowcase(u, env);
  assert.equal(reads.length, 4, 'read again after a minute');
  assert.equal(db.queries.length, 2);
});

test('servedShowcase: a lookup whose request has ended holds no other request', async () => {
  let ended = true;
  globalThis.fetch = async () => (ended ? new Promise(() => {}) : Response.json({ data: [{ path: '/ex-en/find/circulars/circular-1001' }] }));
  const u = new URL('https://deutsche-boerse.goeslive.today/api/news?source=eurex-circulars');
  const env = { ORIGINS };
  servedShowcase(u, env);
  ended = false;
  const s = await Promise.race([servedShowcase(u, env), new Promise((r) => { setTimeout(() => r(null), 200); })]);
  assert.ok(s?.index.eurex.has('/ex-en/find/circulars/circular-1001'), 'from a lookup of its own');
});

test('servedShowcase: without D1 the query indexes only; when no index answers and no D1: null', async () => {
  globalThis.fetch = async () => new Response('', { status: 503 });
  const u = new URL('https://deutsche-boerse.goeslive.today/api/news?source=eurex-circulars');
  assert.equal(await servedShowcase(u, { ORIGINS }), null);
  globalThis.fetch = async () => Response.json({ data: [{ path: '/ex-en/find/circulars/circular-1001' }] });
  const s = await servedShowcase(u, { ORIGINS });
  assert.ok(s.index.eurex.has('/ex-en/find/circulars/circular-1001'));
  assert.equal(s.plans.eurex.size, 0);
});

function fakeCache() {
  const store = new Map();
  return {
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
}

test('cachedNews: a stale entry is served with the links of now (relink), its asOf and x-news-cache kept', async () => {
  let now = Date.parse('2026-12-04T11:30:59Z');
  const compute = async () => new Response(list([circ(C1), circ(C2)]), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
  let copies = new Set();
  const relink = async (text) => relinkNews(text, {
    index: { dbg: new Set(), eurex: copies }, plans: planCopyIndex([]), hosts: HOSTS,
  });
  const env = { NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now };
  const ctx = { waitUntil: () => {} };
  const u = new URL('https://eurex.goeslive.today/api/news?source=eurex-circulars&limit=300');
  const first = await (await cachedNews(u, env, compute, ctx, { relink })).json();
  assert.deepEqual(first.items.map((i) => i.showcaseUrl), [null, null]);
  // ten minutes later both copies are published; the entry is stale, its refresh still running
  now += 600000;
  copies = new Set(['/ex-en/find/circulars/circular-1001', '/ex-de/ressourcen/rundschreiben/circular-1002']);
  const resp = await cachedNews(u, env, compute, ctx, { relink });
  assert.equal(resp.headers.get('x-news-cache'), 'stale');
  const body = await resp.json();
  assert.deepEqual(body.items.map((i) => i.link), [
    'https://eurex.goeslive.today/ex-en/find/circulars/circular-1001',
    'https://eurex.goeslive.today/ex-de/ressourcen/rundschreiben/circular-1002',
  ]);
  assert.equal(body.meta.asOf, '2026-12-04T11:30:59.000Z');
  // without relink (other callers): as before
  const plain = await (await cachedNews(u, env, compute, ctx)).json();
  assert.deepEqual(plain.items.map((i) => i.showcaseUrl), [null, null]);
});
