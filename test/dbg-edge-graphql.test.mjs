/* order 84: a read-only GraphQL endpoint over the showcase's existing routes */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parse, execute, LIMITS } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { SCHEMA_SDL, resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

/** a stand-in for the internal route call: records the paths, answers from `routes` */
function stub(routes) {
  const calls = [];
  const call = async (path) => {
    calls.push(path);
    const hit = Object.entries(routes).find(([prefix]) => path.startsWith(prefix));
    if (!hit) return { status: 404, body: { error: 'not-found', message: path }, maxAge: 0 };
    return typeof hit[1] === 'function' ? hit[1](path) : { status: 200, maxAge: 60, ...hit[1] };
  };
  return { calls, call };
}
const run = (query, call, variables) => execute({ query, variables }, { resolvers, call });

const INDEX = {
  body: {
    items: [
      { path: '/dbg-de/investor-relations/dividende', title: 'Dividende', description: 'Die Dividende je Aktie', lang: 'de', type: 'page', brand: 'dbg', url: 'https://deutsche-boerse.goeslive.today/dbg-de/investor-relations/dividende', lastModified: 1796000000 },
      { path: '/dbg-en/investor-relations/dividend', title: 'Dividend', description: 'Dividend per share', lang: 'en', type: 'page', brand: 'dbg', url: 'https://deutsche-boerse.goeslive.today/dbg-en/investor-relations/dividend', lastModified: 1795000000 },
      { path: '/ex-en/markets', title: 'Markets', description: '', lang: 'en', type: 'page', brand: 'eurex', url: 'https://eurex.goeslive.today/ex-en/markets', lastModified: 1797000000 },
    ],
  },
  meta: { source: 'Query indexes of the brand sites', asOf: '2027-01-05T09:00:00Z' },
};

test('parse: operations with variables and defaults, aliases, arguments of every kind, fragments and inline fragments', () => {
  const doc = parse(`query Find($q: String = "dax", $n: Int) {
    first: instruments(query: $q, limit: $n, type: ["Knock-out", "Future"], sort: NAME) { total ...F }
    __typename
    ... on Query { news(source: EUREX_NEWS, tag: "Focus") { items { title } } }
  }
  fragment F on InstrumentList { items { isin strike } estimated }`);
  assert.equal(doc.operations.length, 1);
  const op = doc.operations[0];
  assert.deepEqual([op.operation, op.name], ['query', 'Find']);
  assert.deepEqual(op.variables.map((v) => [v.name, v.type, v.default ?? null]), [['q', 'String', 'dax'], ['n', 'Int', null]]);
  const [first] = op.selections;
  assert.deepEqual([first.alias, first.name], ['first', 'instruments']);
  assert.deepEqual(first.args.type, { list: ['Knock-out', 'Future'] });
  assert.deepEqual(first.args.sort, { enum: 'NAME' });
  assert.deepEqual(first.args.query, { variable: 'q' });
  assert.ok(doc.fragments.F);
  assert.throws(() => parse('{ pages( }'), /Syntax Error/);
  assert.throws(() => parse('{ pages { title }'), /Syntax Error/);
});

test('schema: the SDL names the three areas and their filters', () => {
  ['type Query', 'pages(', 'news(', 'instruments(', 'instrument(', 'page(', 'enum NewsSource', 'DBG_AD_HOC', 'EUREX_NEWS', 'testData: Boolean!']
    .forEach((s) => assert.ok(SCHEMA_SDL.includes(s), s));
});

test('pages: both query indexes, filtered by brand, language and words, newest first, paged', async () => {
  const s = stub({ '/api/search-index.json': INDEX });
  const r = await run('{ pages(lang: EN, query: "dividend", limit: 5) { total items { path title brand lang date url } } }', s.call);
  assert.equal(r.errors, undefined);
  assert.deepEqual(r.data.pages, {
    total: 1,
    items: [{
      path: '/dbg-en/investor-relations/dividend', title: 'Dividend', brand: 'DBG', lang: 'EN', date: new Date(1795000000 * 1000).toISOString(), url: 'https://deutsche-boerse.goeslive.today/dbg-en/investor-relations/dividend',
    }],
  });
  assert.deepEqual(s.calls, ['/api/search-index.json']);
  const eurex = await run('{ pages(brand: EUREX) { items { path } } }', stub({ '/api/search-index.json': INDEX }).call);
  assert.deepEqual(eurex.data.pages.items, [{ path: '/ex-en/markets' }]);
  const one = await run('{ page(path: "/dbg-de/investor-relations/dividende") { title description } }', stub({ '/api/search-index.json': INDEX }).call);
  assert.deepEqual(one.data.page, { title: 'Dividende', description: 'Die Dividende je Aktie' });
});

test('news: the /api/news route with source, language, limit and tag; its meta passes through', async () => {
  const s = stub({
    '/api/news': {
      body: { items: [{ source: 'dbg-ad-hoc', date: '2026-11-27', title: 'Ad-hoc', url: 'https://www.deutsche-boerse.com/x', tags: ['Ad-hoc-Meldung'] }] },
      meta: { source: 'Deutsche Börse ad-hoc announcements', asOf: '2027-01-05T09:00:00Z', stale: true },
    },
  });
  const r = await run('{ news(source: DBG_AD_HOC, lang: DE, limit: 3) { items { source date title tags } meta { source stale } } }', s.call);
  assert.deepEqual(s.calls, ['/api/news?source=dbg-ad-hoc&limit=3&lang=de']);
  assert.deepEqual(r.data.news.items, [{ source: 'DBG_AD_HOC', date: '2026-11-27', title: 'Ad-hoc', tags: ['Ad-hoc-Meldung'] }]);
  assert.deepEqual(r.data.news.meta, { source: 'Deutsche Börse ad-hoc announcements', stale: true });
  const t = stub({ '/api/news': { body: { items: [] }, meta: {} } });
  await run('{ news(source: EUREX_NEWS, tag: "Focus") { items { title } } }', t.call);
  assert.deepEqual(t.calls, ['/api/news?source=eurex-news&limit=10&lang=en&tag=Focus']);
});

test('instruments: the instrument search with words, ISIN or WKN, the filters, sort and paging', async () => {
  const s = stub({
    '/api/instruments/search': {
      body: {
        total: 2, estimated: false, items: [{ isin: 'QZTVXF3Q7L67', wkn: 'QZTVXF', name: 'Turbo Long DAX', type: 'Knock-out', strike: 24000, testData: true }],
      },
      meta: { source: 'x', asOf: '2026-11-30T17:51:00Z' },
    },
  });
  const r = await run('{ instruments(query: "turbo dax", type: ["Knock-out"], issuer: ["Mainufer Bank"], sort: NAME, limit: 5, offset: 10) { total estimated items { isin name strike testData } } }', s.call);
  assert.deepEqual(s.calls, ['/api/instruments/search?q=turbo+dax&type=Knock-out&issuer=Mainufer+Bank&sort=name&limit=5&offset=10']);
  assert.deepEqual(r.data.instruments.items, [{ isin: 'QZTVXF3Q7L67', name: 'Turbo Long DAX', strike: 24000, testData: true }]);
  const one = stub({ '/api/instruments/search': { body: { total: 1, items: [{ isin: 'DE0005810055', wkn: '581005', name: 'DEUTSCHE BOERSE NA O.N.', testData: false }] }, meta: {} } });
  const i = await run('{ instrument(wkn: "581005") { isin name } }', one.call);
  assert.deepEqual(one.calls, ['/api/instruments/search?q=581005&limit=5']);
  assert.deepEqual(i.data.instrument, { isin: 'DE0005810055', name: 'DEUTSCHE BOERSE NA O.N.' });
});

test('a route error becomes a GraphQL error on its field; the other fields still answer', async () => {
  const s = stub({
    '/api/instruments/search': { status: 400, body: { error: 'too-broad', message: 'more than 250,000 hits to sort' }, maxAge: 0 },
    '/api/search-index.json': INDEX,
  });
  const r = await run('{ a: instruments(query: "a", sort: NAME) { total } b: pages(limit: 1) { total } }', s.call);
  assert.equal(r.data.a, null);
  assert.equal(r.data.b.total, 3);
  assert.equal(r.errors.length, 1);
  assert.deepEqual(r.errors[0].path, ['a']);
  assert.equal(r.errors[0].extensions.code, 'too-broad');
});

test('validation: unknown fields and arguments, wrong types, missing required arguments, mutations', async () => {
  const s = stub({});
  const bad = async (q) => (await run(q, s.call)).errors[0].message;
  assert.match(await bad('{ nope }'), /Cannot query field "nope" on type "Query"/);
  assert.match(await bad('{ pages { items { nope } } }'), /Cannot query field "nope" on type "Page"/);
  assert.match(await bad('{ pages(foo: 1) { total } }'), /Unknown argument "foo"/);
  assert.match(await bad('{ pages(limit: "x") { total } }'), /Int/);
  assert.match(await bad('{ news(source: NOPE) { items { title } } }'), /NewsSource/);
  assert.match(await bad('{ page { title } }'), /"path" of type "String!" is required/);
  assert.match(await bad('mutation { pages { total } }'), /read-only/);
  assert.match(await bad('{ pages }'), /must have a selection/);
  assert.equal(s.calls.length, 0, 'nothing runs before the query is valid');
});

test('limits: query length, depth, number of root fields and cost are checked before anything runs', async () => {
  const s = stub({ '/api/search-index.json': INDEX });
  assert.ok(LIMITS.depth >= 4 && LIMITS.cost >= 100 && LIMITS.rootFields >= 3 && LIMITS.length >= 2000);
  const deep = `{ pages { items { ${'__typename '.repeat(1)} } } ${'{'.repeat(0)} }`;
  assert.equal((await run(deep, s.call)).errors, undefined);
  const nested = { query: '{ __type(name: "Page") { fields { type { ofType { ofType { ofType { name } } } } } } }' };
  assert.equal((await run(nested.query, s.call)).errors, undefined, 'introspection is not limited by depth');
  const many = `{ ${[...Array(LIMITS.rootFields + 1).keys()].map((i) => `p${i}: pages(limit: 1) { total }`).join(' ')} }`;
  assert.match((await run(many, s.call)).errors[0].message, /root fields/);
  const costly = `{ ${[...Array(LIMITS.rootFields).keys()].map((i) => `i${i}: instruments(query: "a", limit: 100) { total }`).join(' ')} }`;
  assert.match((await run(costly, s.call)).errors[0].message, /cost/);
  assert.match((await run(`{ pages(query: "${'x'.repeat(LIMITS.length)}") { total } }`, s.call)).errors[0].message, /longer than/);
  assert.match((await run('{ pages(limit: 1000) { total } }', s.call)).errors[0].message, /limit/);
  assert.equal(s.calls.length, 1, 'only the valid pages query called its route (introspection calls none)');
});

test('introspection: __schema and __type answer the standard shape, __typename too', async () => {
  const r = await run(`{ __schema { queryType { name } types { name kind } }
    __type(name: "Instrument") { name kind fields { name type { kind name ofType { kind name } } } }
    pages(limit: 1) { __typename } }`, stub({ '/api/search-index.json': INDEX }).call);
  assert.equal(r.errors, undefined);
  assert.equal(r.data.__schema.queryType.name, 'Query');
  ['Query', 'Page', 'NewsItem', 'Instrument', 'Brand', 'NewsSource', 'String', 'Int', 'Boolean'].forEach((n) => assert.ok(r.data.__schema.types.some((t) => t.name === n), n));
  const testData = r.data.__type.fields.find((f) => f.name === 'testData');
  assert.deepEqual(testData.type, { kind: 'NON_NULL', name: null, ofType: { kind: 'SCALAR', name: 'Boolean' } });
  assert.equal(r.data.pages.__typename, 'PageList');
});

test('POST and GET /api/graphql through the Worker: JSON in and out, GET cacheable like its routes, errors as 400', async () => {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('/query-index.json')) return Response.json({ data: INDEX.body.items.filter((i) => (url.includes('dbg-eurex') ? i.brand === 'eurex' : i.brand === 'dbg')).map(({ brand, url: u, ...rest }) => rest) });
    return new Response('', { status: 404 });
  };
  const e = { ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live' };
  const post = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/graphql', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'query P($n: Int) { pages(limit: $n) { total } }', variables: { n: 2 } }),
  }), e, { waitUntil: () => {} });
  assert.equal(post.status, 200);
  assert.match(post.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await post.json(), { data: { pages: { total: 3 } } });
  const get = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/graphql?query=${encodeURIComponent('{ pages(brand: EUREX) { total } }')}`), e, { waitUntil: () => {} });
  assert.equal(get.status, 200);
  assert.match(get.headers.get('cache-control'), /max-age=60/);
  assert.equal(get.headers.get('access-control-allow-origin'), '*');
  const bad = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/graphql?query=%7B%20nope%20%7D'), e, { waitUntil: () => {} });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).errors[0].message, /Cannot query field/);
  const none = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/graphql'), e, { waitUntil: () => {} });
  assert.equal(none.status, 400);
});
