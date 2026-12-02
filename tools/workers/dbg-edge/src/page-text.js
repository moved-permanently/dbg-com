/**
 * Full-text search over the page body (order 154), with no admin call: the Worker reads each page
 * of both query indexes from its published .plain.html on aem.live (never www) and keeps its
 * visible text in D1 IMPORTS:
 *
 * - page_text (path PRIMARY KEY, brand, lang, title, body, modified, fetched_at): the text as
 *   read (for snippets); modified is the query index's lastModified when it was read, fetched_at
 *   the time (ms). A page that answered 404 keeps a row with an empty body, so it is not read
 *   again until the index says it changed.
 * - page_text_fts (FTS5: path UNINDEXED, body; unicode61 without diacritics): the same text
 *   folded as the site search folds it (lowercase, ß as ss, no accents), so a query word and its
 *   German forms match as prefixes.
 *
 * Text: headings, paragraphs, list items and block cells, one line each, at most MAX_BODY
 * characters; not the navigation blocks, the blocks whose rows are settings (product codes,
 * ISINs, sources), fragments, metadata or images.
 *
 * Cron (every minute, syncPageText): the plan compares the merged query index with the rows and
 * the change feed's D1 copy (order 142): pages published again after they were read first, then
 * pages whose lastModified is newer, then pages not read yet (the backfill, resumable: a run that
 * stops leaves the rest for the next); rows whose page left the index, or was unpublished after
 * it was read, are dropped. At most PER_RUN pages a run, one at a time, at least SPACING_MS apart
 * (2 a second). Subrequests a run: 2 query indexes, 1 rows read, 1 change copy read, up to 20
 * pages, 1 write batch (and once per isolate 1 for the tables): at most 26.
 * Tests: test/page-text.test.mjs.
 */
import { pageToJson } from './api/content.js';
import { plainText } from './api/page-content.js';
import searchIndex from './api/search-index.js';
import { readCopies } from './changes-copy.js';
import { brands } from './origins.js';
import { outbound } from './outbound.js';
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import { fold, entryLang } from '../../../../blocks/site-search/search.js';
/* eslint-enable import/no-relative-packages */

export const MAX_BODY = 20000;
export const PER_RUN = 20;
export const SPACING_MS = 500;
const FETCH_TIMEOUT_MS = 8000;

/**
 * blocks whose text is not the page's own visible text: navigation, settings rows (readRows,
 * readBlockConfig; test/page-text.test.mjs checks the list against the repository), fragments
 * (their text is the fragment's), metadata
 */
export const SKIPPED_BLOCKS = [
  'breadcrumb', 'sub-navigation', 'fragment', 'metadata', 'section-metadata',
  'content-api', 'futures-prices', 'index-snapshot', 'index-table', 'instrument-search', 'news-feed',
  'page-archive', 'price-chart', 'site-search',
];

/** the visible text of a page's .plain.html: one line per heading, paragraph, item or cell */
export function bodyText(plain) {
  const json = pageToJson(`<main>${plain || ''}</main>`, 'https://localhost/');
  const lines = [];
  json.sections.forEach((section) => section.content.forEach((item) => {
    if (item.type === 'default') lines.push(plainText(item.html));
    else if (!SKIPPED_BLOCKS.includes(item.name)) {
      item.rows.forEach((cells) => cells.forEach((c) => lines.push(plainText(c))));
    }
  }));
  const text = lines.filter(Boolean).join('\n');
  if (text.length <= MAX_BODY) return text;
  const cut = text.slice(0, MAX_BODY);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'))).trim();
}

/** the .plain.html of a page on its origin (a folder's index page: index.plain.html) */
export const plainUrl = (origin, path) => `https://${origin}${path.endsWith('/') ? `${path}index` : path}.plain.html`;

/**
 * what one run does: { fetch: [index items], drop: [paths], waiting }. index: the merged query
 * index ({ path, lastModified, brand, … }); rows: { path, modified, fetched_at }; changes: the
 * change feed's entries ({ path, action, at }).
 */
export function pageTextPlan({
  index, rows, changes = [], perRun = PER_RUN, keepBrands = null,
}) {
  const inIndex = new Map(index.map((p) => [p.path, p]));
  const stored = new Map(rows.map((r) => [r.path, r]));
  const last = new Map();
  changes.forEach((c) => {
    const t = Date.parse(c.at);
    if (!last.has(c.path) || last.get(c.path).t < t) last.set(c.path, { t, action: c.action });
  });
  const unpublished = (path, after = 0) => last.get(path)?.action === 'unpublish' && last.get(path).t > after;
  const drop = rows.filter((r) => {
    if (keepBrands && r.brand && keepBrands.includes(r.brand)) return false;
    return !inIndex.has(r.path) || unpublished(r.path, r.fetched_at);
  }).map((r) => r.path);
  const dropped = new Set(drop);
  const republished = [...last.entries()]
    .filter(([path, c]) => c.action === 'publish' && inIndex.has(path) && !dropped.has(path)
      && (!stored.has(path) || c.t > stored.get(path).fetched_at))
    .sort((a, b) => b[1].t - a[1].t).map(([path]) => inIndex.get(path));
  const seen = new Set(republished.map((p) => p.path));
  const changed = index.filter((p) => !seen.has(p.path) && stored.has(p.path)
    && !dropped.has(p.path)
    && Number(p.lastModified) > Number(stored.get(p.path).modified));
  changed.forEach((p) => seen.add(p.path));
  const missing = index.filter((p) => !seen.has(p.path) && !stored.has(p.path)
    && !unpublished(p.path));
  const todo = [...republished, ...changed, ...missing];
  return { fetch: todo.slice(0, perRun), drop, waiting: Math.max(0, todo.length - perRun) };
}

const TOKEN = /^[\p{L}\p{N}]+$/u;

/** the FTS5 query of one word: its spellings and stems as prefixes, a compound by its last part */
export function ftsExpression({ spellings = [], stems = [], parts = [] }) {
  const last = parts.length ? [parts[parts.length - 1]] : [];
  const forms = [...new Set([...spellings, ...stems, ...last])];
  if (!forms.length || forms.some((t) => !TOKEN.test(t))) return null;
  return forms.map((t) => `"${t}"*`).join(' OR ');
}

const TABLES = [
  'CREATE TABLE IF NOT EXISTS page_text (path TEXT PRIMARY KEY, brand TEXT, lang TEXT, title TEXT, body TEXT, modified INTEGER, fetched_at INTEGER)',
  "CREATE VIRTUAL TABLE IF NOT EXISTS page_text_fts USING fts5(path UNINDEXED, body, tokenize='unicode61 remove_diacritics 2')",
];
const ready = new WeakSet();
async function ensureTables(db) {
  if (ready.has(db)) return;
  await db.batch(TABLES.map((sql) => db.prepare(sql)));
  ready.add(db);
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** one cron run (see the module comment): { fetched, dropped, waiting, failed } */
export async function syncPageText(env, now = Date.now(), {
  perRun = Number(env.PAGE_TEXT_PER_RUN) || PER_RUN, sleep = wait,
} = {}) {
  const db = env.IMPORTS;
  if (!db) return null;
  await ensureTables(db);
  const index = await searchIndex(new URL('https://localhost/api/search-index.json'), env);
  const items = index.body.items || [];
  const { results: rows = [] } = await db.prepare('SELECT path, brand, modified, fetched_at FROM page_text').bind().all();
  const copies = await readCopies(env);
  const changes = Object.values(copies || {}).flatMap((c) => c.items || []);
  // a brand whose index did not answer keeps its rows (an empty answer is not an unpublish)
  const plan = pageTextPlan({
    index: items, rows, changes, perRun, keepBrands: index.meta.missing || null,
  });
  const origins = Object.fromEntries(brands(env).map((b) => [b.brand, b.origin]));
  const writes = [];
  let fetched = 0;
  let failed = 0;
  let lastStart = 0;
  for (let n = 0; n < plan.fetch.length; n += 1) {
    const item = plan.fetch[n];
    const gap = lastStart ? SPACING_MS - (Date.now() - lastStart) : 0;
    if (gap > 0) await sleep(gap); // eslint-disable-line no-await-in-loop
    lastStart = Date.now();
    let text = null;
    try {
      // eslint-disable-next-line no-await-in-loop
      const resp = await outbound(plainUrl(origins[item.brand], item.path), {
        headers: { accept: 'text/html' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cf: { cacheTtl: 0 },
      });
      if (resp.ok) text = bodyText(await resp.text()); // eslint-disable-line no-await-in-loop
      else if (resp.status === 404) text = '';
    } catch { /* tried again next run */ }
    if (text === null) failed += 1;
    else {
      fetched += 1;
      writes.push(db.prepare('DELETE FROM page_text_fts WHERE path = ?').bind(item.path));
      if (text) writes.push(db.prepare('INSERT INTO page_text_fts (path, body) VALUES (?, ?)').bind(item.path, fold(text)));
      writes.push(db.prepare('INSERT OR REPLACE INTO page_text (path, brand, lang, title, body, modified, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(
          item.path,
          item.brand,
          entryLang(item) || null,
          item.title || null,
          text,
          Number(item.lastModified) || 0,
          now,
        ));
    }
  }
  plan.drop.forEach((path) => {
    writes.push(db.prepare('DELETE FROM page_text WHERE path = ?').bind(path));
    writes.push(db.prepare('DELETE FROM page_text_fts WHERE path = ?').bind(path));
  });
  if (writes.length) await db.batch(writes);
  return {
    fetched, dropped: plan.drop.length, waiting: plan.waiting + failed, failed,
  };
}

/**
 * the body hits of a search: per word the set of paths whose text matches it, and how many pages
 * were read (with or without text); { hits: null, pages: 0 } without D1 or before the first run
 * (one D1 batch)
 */
export async function bodyHits(env, words, forms = []) {
  const db = env.IMPORTS;
  if (!db || !words.length) return { hits: null, pages: 0 };
  const expressions = words.map((w, i) => ftsExpression({
    spellings: w, stems: forms[i]?.stems, parts: forms[i]?.parts,
  }));
  const asked = expressions.map((e, i) => [e, i]).filter(([e]) => e);
  try {
    const [count, ...lists] = await db.batch([
      // pages read (also those without text), so a full table equals the index's page count
      db.prepare('SELECT count(*) AS n FROM page_text'),
      ...asked.map(([e]) => db.prepare('SELECT path FROM page_text_fts WHERE page_text_fts MATCH ?').bind(e)),
    ]);
    const hits = words.map(() => new Set());
    asked.forEach(([, i], k) => (lists[k].results || []).forEach((r) => hits[i].add(r.path)));
    return { hits, pages: Number(count.results?.[0]?.n) || 0 };
  } catch {
    return { hits: null, pages: 0 };
  }
}

/** the stored texts of some paths: { path: body } (for snippets; one query) */
export async function pageBodies(env, paths) {
  if (!env.IMPORTS || !paths.length) return {};
  try {
    const { results = [] } = await env.IMPORTS.prepare(`SELECT path, body FROM page_text WHERE path IN (${paths.map(() => '?').join(', ')})`)
      .bind(...paths).all();
    return Object.fromEntries(results.map((r) => [r.path, r.body || '']));
  } catch {
    return {};
  }
}

/*
 * The texts in memory (order 154, measured: a D1 round trip per search made /api/search 233-407 ms
 * in the Worker). All texts are about 1.5 MB, so each isolate keeps them: read from the colo's
 * Cache API copy or, when that is missing, from page_text (one query, in the background), and
 * kept 5 minutes, then read again in the background while the old copy answers. Until an
 * isolate has a copy it answers from the FTS5 table, which finds the same pages (corpusHits;
 * test/page-text.test.mjs compares both).
 */
const CORPUS_TTL_MS = 5 * 60000;
const CORPUS_KEY = 'https://dbg-edge.internal/__page-text/v1';
const memory = new WeakMap();

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * the texts as the search uses them: { pages, texts: [{ path, body, folded }], byPath }; pages:
 * the rows read, also those without text
 */
export function corpusOf(rows = [], pages = rows.length) {
  const texts = rows.filter((r) => r && r.path && r.body)
    .map((r) => ({ path: r.path, body: r.body, folded: fold(r.body) }));
  return { pages, texts, byPath: new Map(texts.map((t) => [t.path, t])) };
}

/** whether a form starts a word of a folded text (what an FTS5 prefix query matches) */
function startsWord(folded, form) {
  let at = folded.indexOf(form);
  while (at !== -1) {
    if (at === 0 || !WORD_CHAR.test(folded[at - 1])) return true;
    at = folded.indexOf(form, at + 1);
  }
  return false;
}

/** per query word the paths whose text has one of its forms at a word start (as ftsExpression) */
export function corpusHits(corpus, words, forms = []) {
  return words.map((w, i) => {
    const parts = forms[i]?.parts || [];
    const last = parts.length ? [parts[parts.length - 1]] : [];
    const all = [...new Set([...w, ...(forms[i]?.stems || []), ...last])];
    return new Set(corpus.texts.filter((t) => all.some((f) => startsWord(t.folded, f)))
      .map((t) => t.path));
  });
}

const cacheOf = () => (typeof caches === 'undefined' ? null : caches.default);

async function loadCorpus(env, state) {
  const { results = [] } = await env.IMPORTS.prepare('SELECT path, body FROM page_text').bind().all();
  const corpus = corpusOf(results);
  Object.assign(state, { corpus, at: Date.now(), loading: null });
  const cache = cacheOf();
  if (cache) {
    const texts = corpus.texts.map((t) => ({ path: t.path, body: t.body }));
    const copy = { pages: corpus.pages, texts };
    await cache.put(CORPUS_KEY, new Response(JSON.stringify(copy), {
      headers: { 'content-type': 'application/json', 'cache-control': `max-age=${CORPUS_TTL_MS / 1000}` },
    }));
  }
  return corpus;
}

/**
 * the texts for a search, or null (then the FTS5 table answers): the isolate's copy (read again in
 * the background after 5 minutes), else the colo's cached copy, else a read in the background
 */
export async function corpusFor(env, ctx, now = Date.now()) {
  if (!env.IMPORTS) return null;
  if (!memory.has(env.IMPORTS)) memory.set(env.IMPORTS, { corpus: null, at: 0, loading: null });
  const state = memory.get(env.IMPORTS);
  const later = (p) => (ctx?.waitUntil ? ctx.waitUntil(p) : p);
  const refresh = () => {
    if (!state.loading) {
      state.loading = loadCorpus(env, state).catch(() => { state.loading = null; });
    }
    return state.loading;
  };
  if (state.corpus) {
    if (now - state.at > CORPUS_TTL_MS) later(refresh());
    return state.corpus;
  }
  const cache = cacheOf();
  const hit = cache ? await cache.match(CORPUS_KEY).catch(() => null) : null;
  if (hit) {
    const copy = await hit.json().catch(() => null);
    if (Array.isArray(copy?.texts)) {
      Object.assign(state, { corpus: corpusOf(copy.texts, Number(copy.pages) || 0), at: now });
      return state.corpus;
    }
  }
  later(refresh());
  return null;
}
