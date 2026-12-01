/* order 108: three gaps the headless example found: page language, GraphQL news up to 300 for the IR lists, total/more in news answers */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { pageLanguage } from '../tools/workers/dbg-edge/src/api/content.js';
import { listTotal } from '../tools/workers/dbg-edge/src/api/news.js';
import { cutNews } from '../tools/workers/dbg-edge/src/api/news-cache.js';
import { execute, limitErrors, queryCost } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('pageLanguage: the html lang, else the folder (/dbg-de, /dbg-en, /ex-en), else null', () => {
  assert.equal(pageLanguage('de-DE', '/dbg-en/x'), 'de-DE', 'what the page says wins');
  assert.equal(pageLanguage(null, '/dbg-de/investor-relations'), 'de');
  assert.equal(pageLanguage('', '/dbg-en/about-us/deutsche-boerse-group'), 'en');
  assert.equal(pageLanguage(null, '/ex-en/markets'), 'en');
  assert.equal(pageLanguage(null, '/ex-de/maerkte'), 'de');
  assert.equal(pageLanguage(null, '/'), null);
  assert.equal(pageLanguage(null, '/library/blocks/chart'), null);
});

test('GET /api/content: the page language is filled from the path when the page has none', async () => {
  globalThis.fetch = async () => new Response('<html><head><title>T</title></head><body><main><div><h1>X</h1></div></main></body></html>', { headers: { 'content-type': 'text/html' } });
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content/dbg-de/investor-relations'), { ORIGINS }, { waitUntil: () => {} });
  assert.equal((await res.json()).lang, 'de');
});

test('listTotal: the count www states on a list page (both markups, both number styles)', () => {
  assert.equal(listTotal('<h1 class="hits-sl-result-count">3,527 results</h1>'), 3527);
  assert.equal(listTotal('<h1 class="hits-sl-result-count">3.571 Ergebnisse</h1>'), 3571);
  assert.equal(listTotal('<h2 class="result-counter">1,205 Results</h2>'), 1205);
  assert.equal(listTotal('<h1 class="hits-sl-result-count">40 results</h1>'), 40);
  assert.equal(listTotal('<p>no count here</p>'), null);
});

test('GET /api/news: total (what the source has) and more (entries beyond this answer)', async () => {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('press-releases')) return new Response(`<h1 class="hits-sl-result-count">3,527 results</h1>${fixture('dbg-press-en.html')}`);
    return new Response('', { status: 404 });
  };
  const body = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=dbg-press&lang=en&limit=20'), { ORIGINS }, { waitUntil: () => {} })).json();
  assert.equal(body.items.length, 10, 'www\'s first page: 10');
  assert.equal(body.total, 3527);
  assert.equal(body.more, true, 'fewer than asked, and the source has more: cut off, not "that is all"');
  assert.ok(Array.isArray(body.items) && body.meta, 'the old fields are still there');
});

test('cutNews: an answer cut to a smaller limit says more; total stays', () => {
  const text = JSON.stringify({ items: [1, 2, 3, 4, 5].map((n) => ({ title: `t${n}` })), total: 5, more: false, meta: {} });
  const cut = JSON.parse(cutNews(text, new URL('https://x/api/news?source=dbg-press&limit=3')));
  assert.deepEqual([cut.items.length, cut.total, cut.more], [3, 5, true]);
  const all = JSON.parse(cutNews(text, new URL('https://x/api/news?source=dbg-press&limit=10')));
  assert.deepEqual([all.items.length, all.total, all.more], [5, 5, false], 'that is all');
});

test('GraphQL news: up to 300 for the three IR sources, 50 for the others; the cost follows the limit', () => {
  assert.deepEqual(limitErrors('{ news(source: DBG_VOTING_RIGHTS, limit: 300) { items { title } } }'), []);
  assert.deepEqual(limitErrors('{ news(source: DBG_AD_HOC, limit: 120) { items { title } } }'), []);
  // since order 114 the press lists page too (test/dbg-edge-press-paging.test.mjs): FEEDS stays at 50
  assert.match(limitErrors('{ news(source: FEEDS, limit: 60) { items { title } } }').join(), /the limit is 50 for FEEDS \(300 for DBG_PRESS, DBG_AD_HOC, DBG_VOTING_RIGHTS, DBG_REGULATORY, EUREX_CIRCULARS, EUREX_NEWS\) \(found 60\)/);
  assert.match(limitErrors('{ news(limit: 60) { items { title } } }').join(), /the limit is 50 for ALL/, 'the default source ALL');
  assert.match(limitErrors('{ news(source: DBG_REGULATORY, limit: 301) { items { title } } }').join(), /the limit is 300 \(found 301\)/);
  assert.match(limitErrors('query ($s: NewsSource, $n: Int) { news(source: $s, limit: $n) { items { title } } }', { s: 'FEEDS', n: 80 }).join(), /50 for FEEDS/, 'variables too');
  assert.equal(queryCost({ query: '{ news(source: DBG_VOTING_RIGHTS, limit: 300) { items { title } } }' }), 301);
});

test('GraphQL news: total, more and meta.partial from /api/news', async () => {
  const call = async () => ({
    status: 200,
    body: { items: [{ source: 'dbg-voting-rights', date: '2026-11-17', title: 'T', tags: [] }], total: 285, more: true },
    meta: { source: 's', asOf: 'a', partial: true },
  });
  const r = await execute({ query: '{ news(source: DBG_VOTING_RIGHTS, lang: EN, limit: 300) { total more items { title } meta { partial } } }' }, { resolvers, call });
  assert.equal(r.errors, undefined);
  assert.deepEqual(r.data.news, { total: 285, more: true, items: [{ title: 'T' }], meta: { partial: true } });
});
