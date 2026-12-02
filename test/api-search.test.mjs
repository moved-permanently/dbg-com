/* order 128: /api/search and GraphQL search, ranked as the site search block ranks */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { searchQuery, SEARCH_LIMITS } from '../tools/workers/dbg-edge/src/api/site-search.js';
import {
  prepare, languageView, twinMap, search,
} from '../blocks/site-search/search.js';
import { execute, limitErrors, queryCost } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';
import { routeGroup } from '../tools/workers/dbg-edge/src/ratelimit.js';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url), 'utf8'));
const INDEX = fixture('search-index-live.json');
const MAP = fixture('language-map-live.json');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const HOST = 'https://deutsche-boerse.goeslive.today';

/** 20 queries of both brands and languages (order 128): the API must rank them as the block does */
export const QUERIES = ['hauptversammlung', 'dividende', 'aktie', 'nachhaltigkeit', 'karriere', 'medienmitteilungen',
  'investor relations', 'annual report', 'sustainability', 'careers', 'clearing', 'xetra', 'dax', 'futures', 'circular',
  'eurex repo', 'options', 'börse frankfurt', 'stimmrechtsmitteilungen', 'deutsche boerse'];

function fakeOrigins() {
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    const brand = url.includes('dbg-eurex') ? 'eurex' : 'dbg';
    if (url.includes('/query-index.json')) {
      return Response.json({ data: INDEX.items.filter((i) => i.brand === brand).map(({ brand: b, url: u, ...row }) => row) });
    }
    if (url.endsWith('/language-map.json')) return Response.json(MAP);
    return new Response('', { status: 404 });
  };
  return calls;
}
const get = (path, headers = {}) => worker.fetch(new Request(`${HOST}${path}`, { headers }), { ORIGINS }, { waitUntil: () => {} });

test('searchQuery: the parameters, normalised; short, empty, odd or long input is a 400 with the API\'s error shape', () => {
  const u = (q) => new URL(`${HOST}/api/search?${q}`);
  assert.deepEqual(searchQuery(u('q=Dax')), {
    q: 'Dax', brands: [], lang: null, limit: 10, offset: 0, types: [], date: '', sort: 'relevance',
  });
  assert.deepEqual(searchQuery(u('q=eurex+repo&brand=eurex&lang=en&limit=50&offset=20&type=circular&date=30d&sort=date')), {
    q: 'eurex repo', brands: ['eurex'], lang: 'en', limit: 50, offset: 20, types: ['circular'], date: '30d', sort: 'date',
  });
  assert.deepEqual(searchQuery(u('q=dax&brand=both')).brands, [], 'both: no brand filter');
  assert.deepEqual(SEARCH_LIMITS, {
    minLength: 2, maxLength: 100, maxWords: 8, maxLimit: 50, maxOffset: 500,
  });
  const bad = [
    ['', /q is required/], ['q=', /q is required/], ['q=%20%20', /q is required/], ['q=a', /at least 2 letters or digits/],
    ['q=!!!', /at least 2 letters or digits/], [`q=${'x'.repeat(101)}`, /longer than 100 characters/],
    ['q=a%00b', /control or invisible characters/], ['q=da%E2%80%8Bx', /control or invisible characters/],
    ['q=one+two+three+four+five+six+seven+eight+nine', /more than 8 words/],
    ['q=dax&brand=xetra', /brand must be dbg, eurex or both/], ['q=dax&lang=fr', /lang must be de or en/],
    ['q=dax&limit=51', /limit must be 1 to 50/], ['q=dax&limit=0', /limit must be 1 to 50/], ['q=dax&limit=x', /limit must be 1 to 50/],
    ['q=dax&offset=501', /offset must be 0 to 500/], ['q=dax&type=video', /type must be/], ['q=dax&date=2d', /date must be/], ['q=dax&sort=title', /sort must be/],
  ];
  bad.forEach(([qs, message]) => {
    assert.throws(() => searchQuery(u(qs)), (e) => e.status === 400 && e.code === 'bad-request' && message.test(e.message), qs);
  });
});

test('GET /api/search: the same results as the site search block for 20 queries, in German and English', async () => {
  fakeOrigins();
  const twins = twinMap(MAP.data);
  for (const lang of ['de', 'en']) {
    const block = languageView(prepare(INDEX.items), lang, twins);
    for (const q of QUERIES) {
      /* eslint-disable no-await-in-loop */
      const want = search(block, { q });
      const res = await get(`/api/search?q=${encodeURIComponent(q)}&lang=${lang}&limit=50`);
      assert.equal(res.status, 200, `${q} ${lang}`);
      const body = await res.json();
      assert.equal(body.total, want.total, `${q} (${lang}): total`);
      assert.deepEqual(body.items.map((i) => i.path), want.items.slice(0, 50).map((x) => x.entry.item.path), `${q} (${lang}): order`);
      /* eslint-enable no-await-in-loop */
    }
  }
});

test('GET /api/search: the answer (items with url on the brand host and image, facets, the index used), paging, brand, ETag', async () => {
  const calls = fakeOrigins();
  const res = await get('/api/search?q=eurex+repo&lang=en&limit=3');
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ['facets', 'index', 'items', 'limit', 'meta', 'offset', 'q', 'total']);
  assert.equal(body.items.length, 3);
  assert.deepEqual(Object.keys(body.items[0]).sort(), ['brand', 'date', 'description', 'image', 'lang', 'other', 'path', 'title', 'type', 'url']);
  const hit = body.items[0];
  assert.match(hit.url, /^https:\/\/(deutsche-boerse|eurex)\.goeslive\.today\//);
  assert.ok(hit.image === null || /^https:\/\/(deutsche-boerse|eurex)\.goeslive\.today\//.test(hit.image));
  assert.ok(hit.date === null || /^\d{4}-\d{2}-\d{2}T/.test(hit.date));
  assert.deepEqual(Object.keys(body.facets), ['brand', 'type']);
  assert.equal(body.index.pages, INDEX.items.length);
  assert.match(body.index.asOf, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(calls.every((u) => !u.includes('www.')), 'no request to www');
  const next = await (await get('/api/search?q=eurex+repo&lang=en&limit=3&offset=3')).json();
  assert.equal(next.items[0].path, (await (await get('/api/search?q=eurex+repo&lang=en&limit=6')).json()).items[3].path);
  const eurex = await (await get('/api/search?q=clearing&brand=eurex')).json();
  assert.ok(eurex.items.every((i) => i.brand === 'eurex'));
  const etag = res.headers.get('etag');
  assert.match(etag, /^W\/"/);
  assert.equal((await get('/api/search?q=eurex+repo&lang=en&limit=3', { 'if-none-match': etag })).status, 304);
  const bad = await get('/api/search?q=a');
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(await bad.json()).sort(), ['error', 'message']);
});

test('the search rate-limit group, a public route, the OpenAPI with an x-example', () => {
  assert.equal(routeGroup(new URL(`${HOST}/api/search?q=dax`), 'GET'), 'search');
  assert.ok(PUBLIC_ROUTES.includes('GET /api/search'));
  const op = OPENAPI.paths['/api/search'].get;
  assert.equal(op['x-example'], 'q=dax&lang=de&limit=5');
  assert.deepEqual(op.parameters.map((p) => p.name), ['q', 'brand', 'lang', 'limit', 'offset', 'type', 'date', 'sort']);
  assert.ok(op.responses['200'].content['application/json'].schema.$ref.endsWith('/SearchResult'));
});

test('GraphQL search(q, brand, lang, limit, offset): the same items; cost 1 plus the limit; limits checked', async () => {
  fakeOrigins();
  const query = '{ search(q: "futures", brand: EUREX, lang: EN, limit: 5) { total items { path url title brand lang type date image } index { asOf pages } } }';
  assert.deepEqual(limitErrors(query), []);
  assert.equal(queryCost({ query }), 6);
  assert.match(limitErrors('{ search(q: "dax", limit: 51) { total } }').join(), /the limit is 50 \(found 51\)/);
  const res = await worker.fetch(new Request(`${HOST}/api/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) }), { ORIGINS }, { waitUntil: () => {} });
  const body = await res.json();
  assert.equal(body.errors, undefined, JSON.stringify(body.errors));
  const api = await (await get('/api/search?q=futures&brand=eurex&lang=en&limit=5')).json();
  assert.deepEqual(body.data.search.items.map((i) => i.path), api.items.map((i) => i.path));
  assert.equal(body.data.search.items[0].brand, 'EUREX');
  const call = async () => ({ status: 400, body: { error: 'bad-request', message: 'q needs at least 2 letters or digits' }, meta: {} });
  const short = await execute({ query: '{ search(q: "a") { total } }' }, { resolvers, call });
  assert.deepEqual([short.data.search, short.errors[0].extensions.code], [null, 'bad-request']);
});
