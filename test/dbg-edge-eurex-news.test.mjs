/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseNews, rssChannel } from '../tools/workers/dbg-edge/src/api/news.js';
import { newsCacheKey, newsWindows } from '../tools/workers/dbg-edge/src/api/news-cache.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const env = {
  ORIGINS: 'eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};
const u = (q) => new URL(`https://eurex.goeslive.today/api/news${q}`);

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    return respond(url, init);
  };
  return calls;
}

test('parseNews reads the Eurex news list: date, title, tags, absolute link', () => {
  const items = parseNews('eurex-news', fixture('eurex-news.html'));
  assert.equal(items.length, 10);
  assert.deepEqual(items[0], {
    source: 'eurex-news',
    date: '2026-12-01',
    title: 'Where Should Investors Look Next: Growth, Value or AI?',
    url: 'https://www.eurex.com/ex-en/find/news-center/news/msci-where-should-investors-look-next-5664572',
    tags: ['Focus', 'Eurex Exchange'],
  });
  assert.deepEqual(items[1].tags, ['Press Release', 'Eurex Clearing', 'Eurex Repo']);
  assert.equal(items[1].title, 'October 2026 figures at Eurex');
});

test('GET /api/news?source=eurex-news reads www.eurex.com/ex-en/find/news-center/news', async () => {
  const calls = withFetch(() => new Response(fixture('eurex-news.html')));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=eurex-news&limit=5&lang=en'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 5);
  assert.equal(body.meta.source, 'Eurex news');
  assert.ok(calls.some((c) => c === 'https://www.eurex.com/ex-en/find/news-center/news'));
});

test('GET /api/news&tag=Focus: only items with that tag, then the limit (the Eurex home page News tab)', async () => {
  withFetch(() => new Response(fixture('eurex-news.html')));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=eurex-news&limit=5&lang=en&tag=focus'), env);
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => i.title), [
    'Where Should Investors Look Next: Growth, Value or AI?',
    'On 10-year anniversary, TRF market looks ahead to future innovation',
    'LTIR quarterly market review – Q3 2026',
    'Singapore LTIR roundtable: Navigating the new fixed income landscape. In partnership with 100 Women in Finance',
    'Five questions every investment committee should ask about Credit Index Futures',
  ]);
});

test('source=all stays circulars, press releases and feed imports (no Eurex news)', async () => {
  const calls = withFetch((url) => new Response(url.includes('eurex.com') ? fixture('eurex-circulars.html') : fixture('dbg-press-en.html')));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/news?source=all&limit=5&lang=en'), env);
  assert.equal(res.status, 200);
  assert.ok(!calls.some((c) => c.includes('/news-center/news')));
});

test('eurex-news has the public lists\' cache windows; the tag is part of the cache key only when set', () => {
  assert.deepEqual(newsWindows(u('?source=eurex-news')), { freshMs: 300000, staleMs: 1800000 });
  // since order 91 without the limit: one entry serves every limit
  assert.equal(newsCacheKey(u('?source=eurex-news&limit=5&lang=en')), 'source=eurex-news&lang=en');
  assert.equal(newsCacheKey(u('?source=eurex-news&limit=5&lang=en&tag=Focus')), 'source=eurex-news&lang=en&tag=focus');
  assert.equal(newsCacheKey(u('?source=eurex-news&tag=+')), newsCacheKey(u('?source=eurex-news')));
});

test('rssChannel names the Eurex news', () => {
  assert.equal(rssChannel(['eurex-news'], 'en').title, 'Eurex news');
  assert.equal(rssChannel(['eurex-news'], 'de').title, 'Eurex-News');
});
