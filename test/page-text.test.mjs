/* order 154: full-text site search over the page body: the text of a page's .plain.html, the backfill plan, the FTS query, the sync from aem.live into D1, snippets, ranking (body below title and description), /api/search with body hits */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  bodyText, plainUrl, pageTextPlan, ftsExpression, syncPageText, SKIPPED_BLOCKS, MAX_BODY, PER_RUN, SPACING_MS,
} from '../tools/workers/dbg-edge/src/page-text.js';
import {
  prepare, search, snippet, markWords,
} from '../blocks/site-search/search.js';
import worker from '../tools/workers/dbg-edge/src/index.js';

const PLAIN = `<div>
  <div class="breadcrumb"><div><div><ul><li><a href="/dbg-de">Deutsche Börse Group</a></li><li><a href="/dbg-de/ir">Investor Relations</a></li></ul></div></div></div>
</div>
<div>
  <h1 id="hv">Hauptversammlung 2026</h1>
  <p>Die ordentliche Hauptversammlung findet am 13. Mai 2026 statt &amp; wird übertragen.</p>
  <ul><li>Einladung und Tagesordnung</li><li>Gegenanträge</li></ul>
  <div class="futures-prices"><div><div>product</div><div>FDAX</div></div></div>
  <div class="table"><div><div>Termin</div><div>Ereignis</div></div><div><div>13.05.2026</div><div>Dividendenzahlung</div></div></div>
  <div class="fragment"><div><div><a href="/fragments/shared/press-contact">/fragments/shared/press-contact</a></div></div></div>
  <div class="section-metadata"><div><div>style</div><div>grey</div></div></div>
</div>
<div>
  <div class="cards"><div><div><picture><img src="./media_1.jpg" alt="Saal"></picture></div><div><h3>Abstimmung</h3><p>Ergebnisse online</p></div></div></div>
  <div class="metadata"><div><div>Title</div><div>Hauptversammlung | Deutsche Börse</div></div></div>
</div>`;

test('bodyText: headings, paragraphs, list items and block cells, one line each; no navigation, settings, fragment, metadata or images', () => {
  const text = bodyText(PLAIN);
  assert.deepEqual(text.split('\n'), [
    'Hauptversammlung 2026',
    'Die ordentliche Hauptversammlung findet am 13. Mai 2026 statt & wird übertragen.',
    'Einladung und Tagesordnung',
    'Gegenanträge',
    'Termin', 'Ereignis', '13.05.2026', 'Dividendenzahlung',
    'Abstimmung', 'Ergebnisse online',
  ]);
  assert.doesNotMatch(text, /FDAX|press-contact|grey|Deutsche Börse Group|Investor Relations|Saal|\| Deutsche Börse/);
  assert.equal(bodyText(''), '');
  const long = `<div><p>${'wort '.repeat(10000)}</p></div>`;
  const cut = bodyText(long);
  assert.ok(cut.length <= MAX_BODY && cut.length > MAX_BODY - 10, 'capped at a word');
  assert.ok(cut.endsWith('wort'));
});

test('SKIPPED_BLOCKS: every block that reads its rows as settings (readRows, readBlockConfig), the navigation blocks, fragment and metadata', () => {
  const settings = readdirSync(new URL('../blocks/', import.meta.url)).filter((b) => {
    const f = new URL(`../blocks/${b}/${b}.js`, import.meta.url);
    return existsSync(f) && /\breadRows\(|\breadBlockConfig\(/.test(readFileSync(f, 'utf8'));
  });
  assert.ok(settings.includes('futures-prices'));
  settings.forEach((b) => assert.ok(SKIPPED_BLOCKS.includes(b), b));
  ['breadcrumb', 'sub-navigation', 'fragment', 'metadata', 'section-metadata'].forEach((b) => assert.ok(SKIPPED_BLOCKS.includes(b), b));
});

test('plainUrl: a page and a folder index page on the brand origin', () => {
  assert.equal(plainUrl('main--dbg-com--moved-permanently.aem.live', '/dbg-de/ir'), 'https://main--dbg-com--moved-permanently.aem.live/dbg-de/ir.plain.html');
  assert.equal(plainUrl('main--dbg-com--moved-permanently.aem.live', '/dbg-de/ims/'), 'https://main--dbg-com--moved-permanently.aem.live/dbg-de/ims/index.plain.html');
});

const T0 = Date.parse('2026-12-02T15:00:00Z');
const row = (path, modified, fetchedAt, extra = {}) => ({
  path, modified, fetched_at: fetchedAt, ...extra,
});
const idx = (path, lastModified, brand = 'dbg') => ({
  path, lastModified, brand, lang: path.includes('-de') ? 'de' : 'en', title: path,
});

test('pageTextPlan: republished pages first (change feed), then changed and missing ones, at most perRun; rows that left the index are dropped', () => {
  const index = [idx('/dbg-de/a', 100), idx('/dbg-de/b', 200), idx('/dbg-de/c', 300), idx('/ex-de/d', 400, 'eurex'), idx('/dbg-de/e', 500)];
  const rows = [row('/dbg-de/a', 100, T0 - 3600e3), row('/dbg-de/b', 150, T0 - 3600e3), row('/dbg-de/e', 500, T0 - 3600e3), row('/dbg-de/old', 50, T0 - 3600e3)];
  const changes = [
    { path: '/dbg-de/a', action: 'publish', at: new Date(T0 - 60e3).toISOString(), brand: 'dbg' },
    { path: '/dbg-de/e', action: 'publish', at: new Date(T0 - 7200e3).toISOString(), brand: 'dbg' },
    { path: '/dbg-de/gone', action: 'unpublish', at: new Date(T0 - 60e3).toISOString(), brand: 'dbg' },
  ];
  const plan = pageTextPlan({
    index, rows, changes, perRun: 3,
  });
  assert.deepEqual(plan.fetch.map((p) => p.path), ['/dbg-de/a', '/dbg-de/b', '/dbg-de/c']);
  assert.deepEqual(plan.drop, ['/dbg-de/old']);
  assert.equal(plan.waiting, 1, '/ex-de/d next run');
  assert.deepEqual(pageTextPlan({
    index, rows: index.map((p) => row(p.path, p.lastModified, T0)), changes: [], perRun: 3,
  }).fetch, [], 'nothing to do');
  const unpub = pageTextPlan({
    index: [idx('/dbg-de/x', 1)], rows: [row('/dbg-de/x', 1, T0 - 600e3)], changes: [{ path: '/dbg-de/x', action: 'unpublish', at: new Date(T0 - 60e3).toISOString() }], perRun: 3,
  });
  assert.deepEqual([unpub.fetch, unpub.drop], [[], ['/dbg-de/x']], 'unpublished after the read: dropped, not read again');
  assert.equal(PER_RUN, 20);
  assert.equal(SPACING_MS, 500, 'at most 2 pages a second');
});

test('ftsExpression: each form as a quoted prefix, OR within a word; a compound by its last part', () => {
  assert.equal(ftsExpression({ spellings: ['dividende'], stems: ['dividend'], parts: [] }), '"dividende"* OR "dividend"*');
  assert.equal(ftsExpression({ spellings: ['boerse', 'borse'], stems: [], parts: [] }), '"boerse"* OR "borse"*');
  assert.equal(ftsExpression({ spellings: ['terminkontrakt'], stems: [], parts: ['termin', 'kontrakt'] }), '"terminkontrakt"* OR "kontrakt"*');
  assert.equal(ftsExpression({ spellings: ['x"y'], stems: [], parts: [] }), null, 'only letters and digits');
});

test('snippet: about 160 characters around the first hit, cut at words, with … and the marks (umlauts and stems)', () => {
  const body = `${'Einleitung '.repeat(30)}Die Börse zahlt eine Dividende von 4,00 Euro je Aktie. ${'Ausblick '.repeat(30)}`;
  const s = snippet(body, markWords('Dividenden', 'de'));
  assert.ok(s.text.startsWith('…') && s.text.endsWith('…'));
  assert.ok(s.text.length <= 170, `${s.text.length}`);
  assert.match(s.text, /Dividende von 4,00 Euro/);
  assert.equal(s.marks.length, 1);
  assert.equal(s.text.slice(...s.marks[0]), 'Dividend');
  const b = snippet('Kurz: die Börse.', markWords('Boerse', 'de'));
  assert.deepEqual(b, { text: 'Kurz: die Börse.', marks: [[10, 15]] });
  assert.equal(snippet('nichts davon', [['dividende']]), null);
  assert.equal(snippet('', [['x']]), null);
});

const page = (path, title, description = '', brand = 'dbg', lang = 'de') => ({
  path, title, description, brand, lang, type: 'page', lastModified: 1796000000,
});
const ENTRIES = prepare([
  page('/dbg-de/ir/dividende', 'Dividende', 'Unsere Ausschüttung'),
  page('/dbg-de/ir/kennzahlen', 'Kennzahlen', 'Die Dividende im Überblick'),
  page('/dbg-de/ir/hauptversammlung', 'Hauptversammlung 2026', 'Einladung'),
  page('/dbg-de/ir/bericht', 'Geschäftsbericht', 'Zahlen und Fakten'),
  page('/dbg-en/ir/agm', 'Annual General Meeting', 'Invitation', 'dbg', 'en'),
]);

test('search with body hits: a page found only in its body comes after every title and description match; all words still needed', () => {
  const bodyHits = [new Set(['/dbg-de/ir/hauptversammlung', '/dbg-de/ir/bericht', '/dbg-de/ir/dividende'])];
  const r = search(ENTRIES, { q: 'Dividende', lang: 'de', bodyHits }, 0);
  const order = r.items.map((x) => x.entry.item.path);
  assert.deepEqual(order.slice(0, 2), ['/dbg-de/ir/dividende', '/dbg-de/ir/kennzahlen'], 'title, then description');
  assert.deepEqual(order.slice(2).sort(), ['/dbg-de/ir/bericht', '/dbg-de/ir/hauptversammlung'], 'then the body-only pages (equal score)');
  assert.deepEqual(r.items.map((x) => Boolean(x.body)), [false, false, true, true], 'marked when a word matched only in the body');
  const two = search(ENTRIES, { q: 'Hauptversammlung Dividende', lang: 'de', bodyHits: [new Set(), new Set(['/dbg-de/ir/hauptversammlung'])] }, 0);
  assert.deepEqual(two.items.map((x) => x.entry.item.path), ['/dbg-de/ir/hauptversammlung'], 'one word in the title, the other in the body');
  const none = search(ENTRIES, { q: 'Dividende', lang: 'de' }, 0);
  assert.deepEqual(none.items.map((x) => x.entry.item.path), ['/dbg-de/ir/dividende', '/dbg-de/ir/kennzahlen'], 'without body hits: as before');
  const en = search(ENTRIES, { q: 'meeting', lang: 'en', bodyHits: [new Set()] }, 0);
  assert.deepEqual(en.items.map((x) => x.entry.item.path), ['/dbg-en/ir/agm'], 'English title matches as before');
});

/* a D1 stand-in on node:sqlite (FTS5 included) */
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, args = []) => ({
    sql,
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true, meta: {} }; },
  });
  return {
    db,
    prepare: (sql) => st(sql),
    batch: async (list) => {
      const out = [];
      for (const s of list) out.push(/^\s*select/i.test(s.sql) ? await s.all() : await s.run()); // eslint-disable-line no-await-in-loop
      return out;
    },
  };
}
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const PAGES = {
  '/dbg-de/ir/hauptversammlung': '<div><h1>Hauptversammlung 2026</h1><p>Der Vorstand schlägt eine Dividende von 4,00 Euro vor. Die Abstimmung erfolgt elektronisch.</p></div>',
  '/dbg-de/ir/bericht': '<div><h1>Geschäftsbericht</h1><p>Nachhaltigkeit ist Teil der Strategie.</p></div>',
  '/ex-de/handel/clearing': '<div><h1>Clearing</h1><p>Eurex Clearing verrechnet alle Geschäfte, auch Optionen.</p></div>',
};
function upstream(index, { pages = PAGES } = {}) {
  const calls = [];
  globalThis.fetch = async (req) => {
    const u = new URL(typeof req === 'string' ? req : req.url);
    calls.push({ host: u.host, path: u.pathname, t: Date.now() });
    if (u.pathname === '/query-index.json') return Response.json({ data: index.filter((r) => (u.host.includes('eurex') ? r.path.startsWith('/ex-') : r.path.startsWith('/dbg-'))) });
    if (u.pathname === '/language-map.json') return Response.json({ data: [] });
    const path = u.pathname.replace(/\.plain\.html$/, '');
    if (u.pathname.endsWith('.plain.html') && pages[path]) return new Response(pages[path], { headers: { 'content-type': 'text/html' } });
    return new Response('', { status: 404 });
  };
  return calls;
}
const INDEX = [
  { path: '/dbg-de/ir/hauptversammlung', title: 'Hauptversammlung 2026', description: 'Einladung', lastModified: 1796000000, lang: 'de' },
  { path: '/dbg-de/ir/bericht', title: 'Geschäftsbericht', description: 'Zahlen und Fakten', lastModified: 1796000000, lang: 'de' },
  { path: '/ex-de/handel/clearing', title: 'Clearing', description: 'Verrechnung', lastModified: 1796000000, lang: 'de' },
];

test('syncPageText: one page at a time from aem.live only, spaced, resumable over runs; a page that left the index is dropped', async () => {
  const IMPORTS = d1();
  const calls = upstream(INDEX);
  const waits = [];
  const env = { ORIGINS, IMPORTS };
  const first = await syncPageText(env, T0, { perRun: 2, sleep: async (ms) => { waits.push(ms); } });
  assert.deepEqual([first.fetched, first.waiting], [2, 1]);
  const pageCalls = calls.filter((c) => c.path.endsWith('.plain.html'));
  assert.ok(pageCalls.every((c) => /^main--dbg-(com|eurex)--moved-permanently\.aem\.live$/.test(c.host)), 'aem.live only');
  assert.ok(waits.length >= 1 && waits.every((ms) => ms <= SPACING_MS), 'spaced');
  const second = await syncPageText(env, T0 + 60e3, { perRun: 2, sleep: async () => {} });
  assert.deepEqual([second.fetched, second.waiting], [1, 0]);
  const rows = IMPORTS.db.prepare('SELECT path, lang, brand FROM page_text ORDER BY path').all().map((r) => ({ ...r }));
  assert.deepEqual(rows.map((r) => r.path), ['/dbg-de/ir/bericht', '/dbg-de/ir/hauptversammlung', '/ex-de/handel/clearing']);
  assert.deepEqual(rows.map((r) => r.brand), ['dbg', 'dbg', 'eurex']);
  assert.equal(IMPORTS.db.prepare("SELECT count(*) AS n FROM page_text_fts WHERE page_text_fts MATCH '\"dividende\"*'").get().n, 1);
  upstream(INDEX.slice(1));
  const third = await syncPageText(env, T0 + 120e3, { perRun: 2, sleep: async () => {} });
  assert.deepEqual([third.fetched, third.dropped], [0, 1]);
  assert.equal(IMPORTS.db.prepare('SELECT count(*) AS n FROM page_text_fts').get().n, 2);
});

test('GET /api/search: a body-only word finds its page with a snippet; title matches first; index.bodyPages; without the table as before', async () => {
  const IMPORTS = d1();
  upstream(INDEX);
  const env = { ORIGINS, IMPORTS };
  await syncPageText(env, T0, { perRun: 10, sleep: async () => {} });
  const get = async (qs) => (await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/search?${qs}`), env, { waitUntil: () => {} })).json();
  const div = await get('q=Dividenden&lang=de');
  assert.equal(div.total, 1);
  assert.equal(div.items[0].path, '/dbg-de/ir/hauptversammlung');
  assert.match(div.items[0].snippet.text, /Dividende von 4,00 Euro/);
  assert.equal(div.items[0].snippet.text.slice(...div.items[0].snippet.marks[0]).toLowerCase(), 'dividend');
  assert.equal(div.index.bodyPages, 3);
  const empty = d1();
  upstream(INDEX, { pages: { '/dbg-de/ir/bericht': PAGES['/dbg-de/ir/bericht'] } });
  await syncPageText({ ORIGINS, IMPORTS: empty }, T0, { perRun: 10, sleep: async () => {} });
  const read = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/search?q=Nachhaltigkeit&lang=de'), { ORIGINS, IMPORTS: empty }, { waitUntil: () => {} })).json();
  assert.equal(read.index.bodyPages, 3, 'pages read, also the two that answered 404 (no text): full equals the index');
  upstream(INDEX);
  const clearing = await get('q=Clearing&lang=de');
  assert.equal(clearing.items[0].path, '/ex-de/handel/clearing');
  assert.equal(clearing.items[0].snippet, null, 'a title match has no snippet');
  const opt = await get('q=Optionen&lang=de');
  assert.deepEqual(opt.items.map((i) => i.path), ['/ex-de/handel/clearing']);
  const bare = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/search?q=Dividende&lang=de'), { ORIGINS }, { waitUntil: () => {} })).json();
  assert.equal(bare.total, 0, 'no D1: title, description and path only');
  assert.equal(bare.index.bodyPages, 0);
});

test('bodySearchVerdict (readiness): a word only in a page\'s text finds that page with a snippet; WARN while the backfill runs', async () => {
  const { bodySearchVerdict } = await import('../tools/smoke/checks.mjs');
  const want = { path: '/dbg-en/ir/auditor', word: 'pricewaterhousecoopers' };
  const hit = { path: '/dbg-en/ir/auditor', snippet: { text: '…PricewaterhouseCoopers GmbH…', marks: [[1, 23]] } };
  const full = { pages: 694, bodyPages: 694 };
  assert.equal(bodySearchVerdict({ total: 1, items: [hit], index: full }, want).status, 'OK');
  assert.match(bodySearchVerdict({ total: 1, items: [hit], index: full }, want).detail, /694 of 694 pages/);
  assert.equal(bodySearchVerdict({ total: 1, items: [{ ...hit, snippet: null }], index: full }, want).status, 'FAIL', 'found, but not from the text');
  assert.equal(bodySearchVerdict({ total: 0, items: [], index: full }, want).status, 'FAIL');
  assert.equal(bodySearchVerdict({ total: 0, items: [], index: { pages: 694, bodyPages: 120 } }, want).status, 'WARN', 'the backfill is still running');
  assert.equal(bodySearchVerdict({ total: 0, items: [], index: { pages: 694, bodyPages: 0 } }, want).status, 'FAIL', 'no text at all: the cron does not fill the table');
  assert.equal(bodySearchVerdict(null, want).status, 'FAIL');
});

test('corpusHits (in memory) finds exactly what the FTS5 table finds: a form at a word start, prefixes, all forms of a word', async () => {
  const { corpusHits, corpusOf } = await import('../tools/workers/dbg-edge/src/page-text.js');
  const { queryForms, fold: f } = await import('../blocks/site-search/search.js');
  const texts = [
    ['/a', 'Die Hauptversammlung beschließt die Dividende.'],
    ['/b', 'Dividendenzahlung am 13. Mai; Börse Frankfurt'],
    ['/c', 'Sonderdividende (keine Wortgrenze) und Wertpapierbörse'],
    ['/d', 'Eurex Clearing AG: clearing-house, Kontrakte'],
    ['/e', ''],
  ];
  const corpus = corpusOf(texts.map(([path, body]) => ({ path, body })));
  assert.equal(corpus.pages, 5);
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE VIRTUAL TABLE t USING fts5(path UNINDEXED, body, tokenize='unicode61 remove_diacritics 2')");
  texts.filter(([, b]) => b).forEach(([p, b]) => db.prepare('INSERT INTO t VALUES (?, ?)').run(p, f(b)));
  const entries = prepare([]);
  ['Dividende', 'Dividenden', 'Börse', 'boerse', 'clearing', 'Terminkontrakt', 'hauptversammlungen beschluss'].forEach((q) => {
    const { words, forms } = queryForms(entries, q, 'de');
    const mem = corpusHits(corpus, words, forms);
    words.forEach((w, i) => {
      const expr = ftsExpression({ spellings: w, stems: forms[i]?.stems, parts: forms[i]?.parts });
      const fts = new Set(db.prepare('SELECT path FROM t WHERE t MATCH ?').all(expr).map((r) => r.path));
      assert.deepEqual([...mem[i]].sort(), [...fts].sort(), `${q} / ${w[0]}`);
    });
  });
  assert.deepEqual([...corpusHits(corpus, [['dividende']], [])[0]].sort(), ['/a', '/b'], 'not inside Sonderdividende');
});
