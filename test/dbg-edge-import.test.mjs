import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { signSession } from '../tools/workers/dbg-edge/src/gate.js';
import {
  slug, parseCsv, eqsPage, figuresPage,
} from '../tools/workers/dbg-edge/src/import/render.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';

// Cloudflare D1 on node:sqlite, as in the instrument search tests.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), sql: db };
}

const NOW = new Date('2026-11-30T18:32:05Z');
const env = (extra = {}) => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ADMIN_API_KEY: 'admin-key',
  OVERLAY_TOKEN: 'overlay-token',
  IMPORT_TOKEN: 'import-token',
  GATE_COOKIE_KEY: 'cookie-key',
  IMPORT_VERIFY_DELAY_MS: '0',
  ...extra,
});

/** Records fetches; admin calls answer `admin` (status), the live page answers 200. */
function withFetch(admin = 200) {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const headers = new Headers(init.headers || (typeof req === 'string' ? {} : req.headers));
    calls.push({ url, method: init.method || 'GET', headers });
    if (url.startsWith('https://admin.hlx.page/')) return new Response('{}', { status: admin });
    if (url.includes('.aem.live/dbg-de/feeds/')) return new Response('<html><h1>ok</h1></html>');
    return new Response('unexpected', { status: 500 });
  };
  return calls;
}

const post = (path, e, { headers = {}, body } = {}) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, {
  method: 'POST', headers, body,
}), e);

test('slug: lower case, umlauts spelled out, dashes, at most 60 characters', () => {
  assert.equal(slug('Mainufer Solar AG hebt Prognose für 2026 an!'), 'mainufer-solar-ag-hebt-prognose-fuer-2026-an');
  assert.equal(slug('Ärger über Öl & Straße'), 'aerger-ueber-oel-strasse');
  assert.ok(slug('x'.repeat(100)).length <= 60);
});

test('parseCsv: section,label,current,previous with quotes; bad input throws a 400', () => {
  const rows = parseCsv('section,label,current,previous\n"Index derivatives, Eurex",FDAX,"1,234.5",1000\nOTC,Swaps,64589,49305\n');
  assert.deepEqual(rows[0], {
    section: 'Index derivatives, Eurex', label: 'FDAX', current: 1234.5, previous: 1000,
  });
  assert.equal(rows.length, 2);
  assert.throws(() => parseCsv('label,current\nx,1'), (e) => e.status === 400);
  assert.throws(() => parseCsv('section,label,current,previous\nA,B,abc,1'), (e) => e.status === 400);
});

test('eqsPage: an announcement as Edge Delivery markup under /dbg-de/feeds/eqs/, escaped, marked as demo', () => {
  const page = eqsPage({
    type: 'ad-hoc', issuer: 'Mainufer Solar AG', isin: 'QZ000DEMO017', wkn: 'DEMO01',
    headline: 'Mainufer Solar AG hebt Prognose an <script>', paragraphs: ['Erster Absatz.', 'Zweiter & letzter.'], date: NOW.toISOString(),
  });
  assert.equal(page.path, '/dbg-de/feeds/eqs/20261130-183205-mainufer-solar-ag-hebt-prognose-an-script');
  assert.equal(page.title, 'Mainufer Solar AG hebt Prognose an <script>');
  assert.match(page.html, /<h1>Mainufer Solar AG hebt Prognose an &lt;script&gt;<\/h1>/);
  assert.match(page.html, /<div class="topline">[\s\S]*30\.11\.2026[\s\S]*Ad-hoc-Mitteilung/);
  assert.match(page.html, /QZ000DEMO017/);
  assert.match(page.html, /<p>Zweiter &amp; letzter\.<\/p>/);
  assert.match(page.html, /<div class="info-box">[\s\S]*Demo/);
  assert.match(page.html, /<div class="metadata">[\s\S]*<p>Title<\/p>/);
  assert.doesNotMatch(page.html, /<script>/);
});

test('figuresPage: monthly figures with the three largest rises as highlights and a change column', () => {
  const page = figuresPage([
    { section: 'Traded contracts (million)', label: 'Index derivatives', current: 60.7, previous: 53.0 },
    { section: 'Traded contracts (million)', label: 'Interest rate derivatives', current: 114.2, previous: 80.4 },
    { section: 'Traded contracts (million)', label: 'Equity derivatives', current: 25.1, previous: 24.2 },
    { section: 'OTC Clearing (billion EUR)', label: 'Notional outstanding', current: 64589, previous: 49305 },
  ], '2026-11', NOW);
  assert.equal(page.path, '/dbg-de/feeds/figures/2026-11');
  assert.match(page.title, /November 2026/);
  const highlights = page.html.match(/<div class="text-highlight">([\s\S]*?)<\/ul>/)[1];
  assert.deepEqual([...highlights.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1].split(':')[0]), [
    'Interest rate derivatives', 'Notional outstanding', 'Index derivatives',
  ]);
  assert.match(page.html, /<div class="table">[\s\S]*Interest rate derivatives[\s\S]*\+42%/);
  assert.match(page.html, /<strong>OTC Clearing \(billion EUR\)<\/strong>/);
  assert.throws(() => figuresPage([], '2026-13', NOW), (e) => e.status === 400);
});

test('overlay: only feed paths, only with the overlay token, stored markup as HTML', async () => {
  const e = env();
  const page = eqsPage({ issuer: 'Mainufer Solar AG', headline: 'Test', paragraphs: ['x'], date: NOW.toISOString() });
  await e.IMPORTS.prepare('INSERT INTO docs (path, feed, title, html, created) VALUES (?, ?, ?, ?, ?)')
    .bind(page.path, 'eqs', page.title, page.html, NOW.toISOString()).run();
  const get = (path, auth) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/_overlay${path}`, {
    headers: auth ? { authorization: auth } : {},
  }), e);
  assert.equal((await get('/dbg-de/media.html', 'Bearer overlay-token')).status, 404, 'not a feed path');
  assert.equal((await get(`${page.path}.html`)).status, 401);
  assert.equal((await get(`${page.path}.html`, 'Bearer wrong')).status, 401);
  const ok = await get(`${page.path}.html`, 'Bearer overlay-token');
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-type'), /text\/html/);
  assert.equal(await ok.text(), page.html);
  assert.equal((await get('/dbg-de/feeds/eqs/missing.html', 'Bearer overlay-token')).status, 404);
});

test('overlay (order 167): an IR announcement detail only when the announcement plan wrote it; the site\'s own pages there stay the site\'s', async () => {
  const e = env();
  const mine = '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-1';
  const other = '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-2';
  const add = (path, feed) => e.IMPORTS.prepare('INSERT INTO docs (path, feed, title, html, created) VALUES (?, ?, ?, ?, ?)')
    .bind(path, feed, 'Testdaten', `<html>${feed}</html>`, NOW.toISOString()).run();
  await add(mine, 'announcement');
  await add(other, 'eqs');
  const get = (path) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/_overlay${path}.html`, {
    headers: { authorization: 'Bearer overlay-token' },
  }), e);
  const ok = await get(mine);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '<html>announcement</html>');
  assert.equal((await get(other)).status, 404, 'a row of another feed under an IR list');
  assert.equal((await get('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen')).status, 404, 'the list itself');
  assert.equal((await get('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-3')).status, 404);
});

test('POST /api/import/eqs: store, preview, publish and verify, with timings per step', async () => {
  const calls = withFetch();
  const e = env();
  const res = await post('/api/import/eqs', e, { headers: { authorization: 'Bearer import-token' } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.match(body.path, /^\/dbg-de\/feeds\/eqs\/\d{8}-\d{6}-/);
  assert.equal(body.url, `https://deutsche-boerse.goeslive.today${body.path}`);
  assert.deepEqual(body.steps.map((s) => s.step), ['parse', 'render', 'store', 'preview', 'publish', 'verify']);
  assert.ok(body.steps.every((s) => typeof s.ms === 'number'));
  assert.equal(typeof body.totalMs, 'number');
  const admin = calls.filter((c) => c.url.startsWith('https://admin.hlx.page/'));
  assert.deepEqual(admin.map((c) => `${c.method} ${c.url}`), [
    `POST https://admin.hlx.page/preview/moved-permanently/dbg-com/main${body.path}`,
    `POST https://admin.hlx.page/live/moved-permanently/dbg-com/main${body.path}`,
  ]);
  assert.equal(admin[0].headers.get('authorization'), 'token admin-key');
  assert.equal(admin[0].headers.get('x-content-source-authorization'), 'Bearer overlay-token');
  const stored = await e.IMPORTS.prepare('SELECT title FROM docs WHERE path = ?').bind(body.path).first();
  assert.ok(stored.title);
  const runs = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/runs', {
    headers: { authorization: 'Bearer import-token' },
  }), e);
  const list = await runs.json();
  assert.equal(list.items[0].path, body.path);
  assert.equal(list.items[0].ok, true);
});

test('POST /api/import/figures takes a CSV body; a signed-in session may import too', async () => {
  withFetch();
  const e = env();
  const session = await signSession({ user: 'someone@adobe.com', orgs: ['X'], exp: Math.floor(Date.now() / 1000) + 600 }, 'cookie-key');
  const csv = 'section,label,current,previous\nTraded contracts (million),Index derivatives,60.7,53.0\n';
  const res = await post('/api/import/figures?month=2026-11', e, {
    headers: { cookie: `dbg_gate=${session}`, 'content-type': 'text/csv' }, body: csv,
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.path, '/dbg-de/feeds/figures/2026-11');
  assert.equal(body.by, 'someone@adobe.com');
});

test('import: 401 without sign-in or token, 404 for an unknown feed, 503 when not set up, 502 when preview fails', async () => {
  withFetch();
  assert.equal((await post('/api/import/eqs', env())).status, 401);
  assert.equal((await post('/api/import/eqs', env(), { headers: { authorization: 'Bearer nope' } })).status, 401);
  const auth = { headers: { authorization: 'Bearer import-token' } };
  assert.equal((await post('/api/import/unknown', env(), auth)).status, 404);
  assert.equal((await post('/api/import/eqs', env({ ADMIN_API_KEY: undefined }), auth)).status, 503);
  const calls = withFetch(403);
  const failed = await post('/api/import/eqs', env(), auth);
  assert.equal(failed.status, 502);
  const body = await failed.json();
  assert.equal(body.ok, false);
  assert.equal(body.steps.at(-1).step, 'preview');
  assert.equal(body.steps.at(-1).status, 403);
  assert.equal(calls.filter((c) => c.url.includes('/live/')).length, 0, 'nothing published after a failed preview');
});

test('GET /api/news?source=feeds lists the published imports, newest first, one per page', async () => {
  const e = env();
  const add = (feed, path, title, at, ok = 1) => e.IMPORTS.prepare(`INSERT INTO runs (feed, path, url, title, ok, steps, total_ms, at, by)
    VALUES (?, ?, ?, ?, ?, '[]', 5000, ?, 'x')`).bind(feed, path, `https://deutsche-boerse.goeslive.today${path}`, title, ok, at).run();
  await add('eqs', '/dbg-de/feeds/eqs/a', 'Erste Meldung', '2026-11-30T17:00:00.000Z');
  await add('figures', '/dbg-de/feeds/figures/2026-11', 'Eurex-Monatszahlen November 2026 (Demo)', '2026-11-30T18:00:00.000Z');
  await add('eqs', '/dbg-de/feeds/eqs/a', 'Erste Meldung', '2026-11-30T18:30:00.000Z');
  await add('eqs', '/dbg-de/feeds/eqs/b', 'Fehlgeschlagen', '2026-11-30T18:40:00.000Z', 0);
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=feeds&limit=5'), e);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => i.title), ['Erste Meldung', 'Eurex-Monatszahlen November 2026 (Demo)']);
  assert.deepEqual(body.items[0], {
    source: 'feeds',
    date: '2026-11-30',
    time: '2026-11-30T18:30:00.000Z',
    title: 'Erste Meldung',
    url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/a',
    tags: ['Demo-Feed', 'Mitteilung'],
    // a feed import is a showcase page itself (order 111)
    showcaseUrl: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/a',
    // order 203: where the list links (our copy of a circular, else url)
    link: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/a',
  });
  assert.equal(body.meta.mock, true);
  assert.match(res.headers.get('cache-control'), /max-age=15\b/);
});

test('GET /api/import/indexed: searchable once the query index lists the page; the time after publish stays with the run', async () => {
  const e = env();
  await e.IMPORTS.prepare(`INSERT INTO runs (feed, path, url, title, ok, steps, total_ms, at, by)
    VALUES ('eqs', '/dbg-de/feeds/eqs/a', 'u', 'A', 1, '[]', 5000, ?, 'x')`).bind(new Date(Date.now() - 45000).toISOString()).run();
  let listed = false;
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, init });
    if (url.startsWith('https://main--dbg-com--moved-permanently.aem.live/query-index.json')) {
      return Response.json({ data: listed ? [{ path: '/dbg-de/feeds/eqs/a' }] : [{ path: '/dbg-de' }] });
    }
    return new Response('unexpected', { status: 500 });
  };
  const get = (path, headers = { authorization: 'Bearer import-token' }) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, { headers }), e);
  const before = await (await get('/api/import/indexed?path=/dbg-de/feeds/eqs/a')).json();
  assert.deepEqual([before.indexed, before.indexedAfterMs], [false, null]);
  assert.equal(calls[0].init.cf.cacheTtlByStatus['200-299'], 0, 'the check reads the index uncached');
  listed = true;
  const after = await (await get('/api/import/indexed?path=/dbg-de/feeds/eqs/a')).json();
  assert.equal(after.indexed, true);
  assert.ok(after.indexedAfterMs >= 39000 && after.indexedAfterMs < 45000, 'from the end of the 5 s run, 45 s ago');
  const again = await (await get('/api/import/indexed?path=/dbg-de/feeds/eqs/a')).json();
  assert.equal(again.indexedAfterMs, after.indexedAfterMs, 'measured once, then kept');
  const runs = await (await get('/api/import/runs')).json();
  assert.equal(runs.items[0].indexedMs, after.indexedAfterMs);
  assert.equal((await get('/api/import/indexed?path=/dbg-de/feeds/eqs/nope')).status, 404);
  assert.equal((await get('/api/import/indexed')).status, 400);
  assert.equal((await get('/api/import/indexed?path=/dbg-de/feeds/eqs/a', {})).status, 401);
});
