/* order 111: news items link the showcase's own copy, when there is one */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { showcasePath, withShowcaseLinks } from '../tools/workers/dbg-edge/src/api/news.js';
import { execute } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('showcasePath: a www link as the path the import gives it, with its brand; other hosts null', () => {
  assert.deepEqual(showcasePath('https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/Deutsche-B-rse-Group-Receives-X-5789320'), {
    brand: 'dbg', path: '/dbg-en/media/news-stories/press-releases/deutsche-b-rse-group-receives-x-5789320',
  });
  assert.deepEqual(showcasePath('https://www.eurex.com/ex-en/find/circulars/circular-5789404'), { brand: 'eurex', path: '/ex-en/find/circulars/circular-5789404' });
  assert.deepEqual(showcasePath('https://deutsche-boerse.com/dbg-de/x.html'), { brand: 'dbg', path: '/dbg-de/x' });
  assert.equal(showcasePath('https://example.com/x'), null);
  assert.equal(showcasePath(null), null);
});

test('withShowcaseLinks: showcaseUrl on the brand host where the query index has the page, else null', () => {
  const items = [
    { title: 'A', url: 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/A-1' },
    { title: 'B', url: 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/B-2' },
    { title: 'C', url: 'https://www.eurex.com/ex-en/find/circulars/c-3' },
    { title: 'D', url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/x', source: 'feeds' },
  ];
  const index = { dbg: new Set(['/dbg-en/media/news-stories/press-releases/a-1']), eurex: new Set(['/ex-en/find/circulars/c-3']) };
  assert.deepEqual(withShowcaseLinks(items, index).map((i) => i.showcaseUrl), [
    'https://deutsche-boerse.goeslive.today/dbg-en/media/news-stories/press-releases/a-1',
    null,
    'https://eurex.goeslive.today/ex-en/find/circulars/c-3',
    'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/x',
  ]);
  assert.deepEqual(withShowcaseLinks(items, null).map((i) => i.showcaseUrl), [null, null, null, 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/x'], 'no index: no links, no failure');
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('GET /api/news: showcaseUrl next to url, from one lookup of the query indexes', async () => {
  const html = fixture('dbg-press-en.html');
  const first = /<a class="search-hit-download-title" href="([^"]+)"/.exec(html)[1];
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    if (url.includes('press-releases')) return new Response(html);
    if (url.includes('main--dbg-com--moved-permanently.aem.live/query-index.json')) {
      return Response.json({ data: [{ path: first.toLowerCase().replace(/\/+$/, ''), title: 'x', lastModified: 1 }] });
    }
    if (url.includes('query-index.json')) return Response.json({ data: [] });
    return new Response('', { status: 404 });
  };
  const body = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=dbg-press&lang=en&limit=10'), { ORIGINS }, { waitUntil: () => {} })).json();
  assert.equal(body.items[0].showcaseUrl, `https://deutsche-boerse.goeslive.today${first.toLowerCase()}`);
  assert.ok(body.items.slice(1).every((i) => i.showcaseUrl === null));
  assert.ok(body.items[0].url.startsWith('https://www.deutsche-boerse.com/'), 'the www link stays');
  assert.equal(calls.filter((u) => u.includes('query-index.json')).length, 2, 'one lookup: the two query indexes');
});

test('GraphQL NewsItem.showcaseUrl', async () => {
  const call = async () => ({ status: 200, body: { items: [{ source: 'dbg-press', title: 'T', url: 'https://www.deutsche-boerse.com/x', showcaseUrl: 'https://deutsche-boerse.goeslive.today/x', tags: [] }], total: 1, more: false }, meta: {} });
  const r = await execute({ query: '{ news(source: DBG_PRESS) { items { url showcaseUrl } } }' }, { resolvers, call });
  assert.deepEqual(r.data.news.items, [{ url: 'https://www.deutsche-boerse.com/x', showcaseUrl: 'https://deutsche-boerse.goeslive.today/x' }]);
});
