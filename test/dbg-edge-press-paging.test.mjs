/* order 114: the press lists (dbg-press, eurex-circulars, eurex-news) read further www pages, bounded */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  PRESS_PAGING, IR_PAGING, listSearchAction, listPageUrl, readPagedList, maxLimit, readsPages,
} from '../tools/workers/dbg-edge/src/api/news.js';
import { newsCacheKey, fullNewsUrl } from '../tools/workers/dbg-edge/src/api/news-cache.js';
import { limitErrors, queryCost } from '../tools/workers/dbg-edge/src/api/graphql.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const fmt = (d) => d.toLocaleDateString('en-US', {
  month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC',
});
/** n days, one every `step` days back from `from` days ago */
const days = (n, from = 0, step = 3) => Array.from({ length: n }, (_, i) => new Date(NOW - (from + i * step) * 86400000));

const DBG_LIST = 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases';
const DBG_ACTION = '/dbg-en/media/news-stories/press-releases/2584!search';
const dbgPage = (list) => `<html><body><form class="hits-sl-header" action="${DBG_ACTION}"></form>
  <h1 class="hits-sl-result-count">3,527 results</h1>
  ${list.map((d, i) => `<div class="search-result-hit"><p class="search-hit-teaser-date">${fmt(d)}</p>
  <a class="search-hit-download-title" href="/dbg-en/media/news-stories/press-releases/Release-${d.getTime()}-${i}">Release ${fmt(d)}</a></div>`).join('')}</body></html>`;

const EX_LIST = 'https://www.eurex.com/ex-en/find/circulars';
const EX_ACTION = '/ex-en/find/circulars/1720!search';
const exPage = (list) => `<html><body><form class="on-site-search-form" data-js-id="on-site-search-input-form" action="/ex-en/search/2432!search"></form>
  <form class="on-site-search-form" data-js-id="on-site-search-input-form" action="${EX_ACTION}"></form>
  <h2 class="result-counter">3,936 Results</h2>
  ${list.map((d, i) => `<a class="teasable-search-result-link" href="/ex-en/find/circulars/circular-${d.getTime()}${i}"><p class="search-result-date">Release date: ${fmt(d)}</p>
  <h2 class="search-result-tagline">Circulars | Eurex Clearing</h2><h1 class="search-result-description">Circular ${fmt(d)}</h1></a>`).join('')}</body></html>`;

test('the bounds of the press lists: 50 a page, the last 12 months or 300 items, 6 pages; limit up to 300', () => {
  assert.deepEqual({ ...PRESS_PAGING, budgetMs: undefined }, {
    perPage: 50, maxItems: 300, months: 12, maxPages: 6, budgetMs: undefined,
  });
  assert.equal(PRESS_PAGING.budgetMs, IR_PAGING.budgetMs, 'the same time budget as the IR lists');
  ['dbg-press', 'eurex-circulars', 'eurex-news', 'dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory'].forEach((s) => assert.equal(maxLimit(s), 300, s));
  ['feeds', 'all'].forEach((s) => assert.equal(maxLimit(s), 50, s));
});

test('readsPages: the IR lists always; a press list only beyond www\'s first page (more than 10); all and feeds never', () => {
  assert.equal(readsPages('dbg-voting-rights', 3), true);
  assert.equal(readsPages('dbg-press', 10), false, 'a widget with 10 or fewer: the first page, 1 request');
  assert.equal(readsPages('dbg-press', 11), true);
  assert.equal(readsPages('eurex-news', 50), true);
  assert.equal(readsPages('all', 50), false);
  assert.equal(readsPages('feeds', 50), false);
});

test('listSearchAction and listPageUrl: the list\'s own search action (not the site search), a page of 50 on its host', () => {
  assert.equal(listSearchAction(dbgPage([]), DBG_LIST), DBG_ACTION);
  assert.equal(listSearchAction(exPage([]), EX_LIST), EX_ACTION, 'the circulars\' form, not /ex-en/search');
  assert.equal(listSearchAction('<html>no form</html>', EX_LIST), null);
  assert.equal(listPageUrl(EX_LIST, EX_ACTION, 1), `https://www.eurex.com${EX_ACTION}?query=&hitsPerPage=50&pageNum=1`);
  assert.equal(listPageUrl(DBG_LIST, DBG_ACTION, 0), `https://www.deutsche-boerse.com${DBG_ACTION}?query=&hitsPerPage=50&pageNum=0`);
});

/** fake www: the first page (10) and the pages of 50 of one list */
function www(list, action, render, pagesOf50) {
  const calls = [];
  const fetchPage = async (url) => {
    calls.push(url);
    if (url === list) return render(pagesOf50[0].slice(0, 10));
    if (!url.includes(`${action}?`)) throw new Error(`unexpected ${url}`);
    return render(pagesOf50[Number(new URL(url).searchParams.get('pageNum'))] || []);
  };
  return { calls, fetchPage };
}

test('readPagedList: a press list stops at 12 months, a page at a time; Eurex markup and host too', async () => {
  // a release every 3 days: 50 a page is 150 days, so 12 months end on the third page
  const dbg = www(DBG_LIST, DBG_ACTION, dbgPage, [days(50), days(50, 150), days(50, 300), days(50, 450)]);
  const r = await readPagedList('dbg-press', 'en', { now: NOW, fetchPage: dbg.fetchPage });
  const cutoff = new Date(NOW - 365.25 * 86400000).toISOString().slice(0, 10);
  assert.ok(r.items.every((i) => i.date >= cutoff), 'nothing older than 12 months');
  assert.equal(r.items.length, 122, 'the releases of the last 365 days (one every 3 days)');
  assert.equal(r.pages, 4, 'the first page and three of 50: the third reaches past 12 months, so no fourth');
  assert.equal(r.total, 3527);
  assert.equal(r.partial, false);
  const ex = www(EX_LIST, EX_ACTION, exPage, [days(50), days(50, 150), days(50, 300)]);
  const e = await readPagedList('eurex-circulars', 'en', { now: NOW, fetchPage: ex.fetchPage });
  assert.equal(e.items.length, 122);
  assert.ok(ex.calls.slice(1).every((u) => u.startsWith(`https://www.eurex.com${EX_ACTION}?`)), 'the pages on www.eurex.com');
  assert.equal(e.items[0].url.startsWith('https://www.eurex.com/ex-en/find/circulars/circular-'), true);
  assert.equal(e.total, 3936);
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
function fakeWww() {
  const calls = [];
  const pages = [days(50), days(50, 150), days(50, 300)];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('query-index.json')) return Response.json({ data: [] });
    calls.push(url);
    if (url.includes(`${DBG_ACTION}?`)) return new Response(dbgPage(pages[Number(new URL(url).searchParams.get('pageNum'))] || []));
    if (url.startsWith(DBG_LIST)) return new Response(dbgPage(pages[0].slice(0, 10)));
    if (url.includes(`${EX_ACTION}?`)) return new Response(exPage(pages[Number(new URL(url).searchParams.get('pageNum'))] || []));
    if (url.startsWith(EX_LIST)) return new Response(exPage(pages[0].slice(0, 10)));
    return new Response('', { status: 404 });
  };
  return calls;
}
const get = (path) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`), { ORIGINS }, { waitUntil: () => {} });

test('GET /api/news: a press list with limit 10 reads one page; with more, the further pages; total, more and showcaseUrl as before', async () => {
  const realNow = Date.now;
  Date.now = () => NOW;
  try {
    let calls = fakeWww();
    const ten = await (await get('/api/news?source=dbg-press&lang=en&limit=10')).json();
    assert.equal(ten.items.length, 10);
    assert.equal(calls.length, 1, 'a widget costs one www request, as before');
    assert.deepEqual([ten.total, ten.more], [3527, true]);
    calls = fakeWww();
    const all = await (await get('/api/news?source=dbg-press&lang=en&limit=300')).json();
    assert.ok(all.items.length > 100 && all.items.length <= 122, String(all.items.length));
    assert.equal(calls.length, 4, 'the first page and three of 50');
    assert.deepEqual([all.total, all.more], [3527, true], 'www has more than the last 12 months');
    assert.ok(all.items.every((i) => 'showcaseUrl' in i));
    assert.deepEqual(Object.keys(all).sort(), ['items', 'meta', 'more', 'total'], 'the same shape');
    calls = fakeWww();
    const circulars = await (await get('/api/news?source=eurex-circulars&limit=120')).json();
    assert.equal(circulars.items.length, 120);
    calls = fakeWww();
    await get('/api/news?source=all&limit=50');
    assert.equal(calls.filter((u) => u.includes('!search')).length, 0, 'all stays on the first pages');
  } finally {
    Date.now = realNow;
  }
});

test('the news cache: a press list beyond the first page has its own entry; the others keep theirs', () => {
  const u = (q) => new URL(`https://deutsche-boerse.goeslive.today/api/news?${q}`);
  assert.equal(newsCacheKey(u('source=dbg-press&lang=en&limit=3')), 'source=dbg-press&lang=en', 'unchanged for widgets');
  assert.equal(newsCacheKey(u('source=dbg-press&lang=en&limit=10')), 'source=dbg-press&lang=en');
  assert.equal(newsCacheKey(u('source=dbg-press&lang=en&limit=50')), 'source=dbg-press&lang=en&pages=all');
  assert.equal(newsCacheKey(u('source=eurex-news&limit=300&tag=Focus')), 'source=eurex-news&lang=en&tag=focus&pages=all');
  assert.equal(newsCacheKey(u('source=dbg-ad-hoc&lang=de&limit=50')), 'source=dbg-ad-hoc&lang=de', 'the IR keys as they were');
  const limit = (q) => fullNewsUrl(u(q)).searchParams.get('limit');
  assert.equal(limit('source=dbg-press&limit=3'), '10', 'the first page');
  assert.equal(limit('source=dbg-press&limit=20'), '300');
  assert.equal(limit('source=dbg-ad-hoc&limit=3'), '300');
  assert.equal(limit('source=all&limit=3'), '50');
});

test('GraphQL news: up to 300 for the press lists too; the cost follows the limit', () => {
  ['DBG_PRESS', 'EUREX_CIRCULARS', 'EUREX_NEWS', 'DBG_AD_HOC'].forEach((s) => assert.deepEqual(limitErrors(`{ news(source: ${s}, limit: 300) { items { title } } }`), [], s));
  assert.match(limitErrors('{ news(source: FEEDS, limit: 60) { items { title } } }').join(), /the limit is 50 for FEEDS \(300 for DBG_PRESS, DBG_AD_HOC, DBG_VOTING_RIGHTS, DBG_REGULATORY, EUREX_CIRCULARS, EUREX_NEWS\) \(found 60\)/);
  assert.match(limitErrors('{ news(limit: 60) { items { title } } }').join(), /the limit is 50 for ALL/);
  assert.equal(queryCost({ query: '{ news(source: DBG_PRESS, limit: 300) { items { title } } }' }), 301);
  assert.match(limitErrors('{ a: news(source: DBG_PRESS, limit: 300) { total } b: news(source: EUREX_NEWS, limit: 300) { total } }').join(), /costs 602, more than 500/, 'two full lists in one query: over the cost cap');
});
