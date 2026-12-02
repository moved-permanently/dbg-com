/* order 99: the OpenAPI 3.1 description of the public read API, checked against the router and real answers */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { routeGroup } from '../tools/workers/dbg-edge/src/ratelimit.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const apiFixture = (name) => JSON.parse(fixture(`api/${name}`));
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const operations = () => Object.entries(OPENAPI.paths).flatMap(([path, item]) => METHODS
  .filter((m) => item[m]).map((m) => ({ method: m.toUpperCase(), path, op: item[m], item })));

/* ---------- a small JSON Schema check for the subset the description uses ---------- */

const deref = (schema) => {
  if (!schema?.$ref) return schema;
  const name = schema.$ref.replace('#/components/schemas/', '');
  const target = OPENAPI.components.schemas[name];
  assert.ok(target, `unknown $ref ${schema.$ref}`);
  return target;
};
const typeOf = (v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
};
function check(schemaIn, value, at = '$') {
  const schema = deref(schemaIn);
  if (!schema || Object.keys(schema).length === 0) return [];
  if (schema.anyOf) {
    const results = schema.anyOf.map((s) => check(s, value, at));
    return results.some((r) => !r.length) ? [] : [`${at}: matches none of anyOf (${results.map((r) => r[0]).join(' | ')})`];
  }
  const errors = [];
  if (schema.type) {
    const types = [].concat(schema.type);
    const t = typeOf(value);
    if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return [`${at}: ${t}, want ${types.join('|')}`];
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if (typeOf(value) === 'object') {
    const props = schema.properties || {};
    (schema.required || []).forEach((k) => { if (!(k in value)) errors.push(`${at}: missing ${k}`); });
    Object.entries(value).forEach(([k, v]) => {
      if (props[k]) errors.push(...check(props[k], v, `${at}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${at}: unexpected ${k}`);
      else if (typeof schema.additionalProperties === 'object') errors.push(...check(schema.additionalProperties, v, `${at}.${k}`));
    });
  }
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => errors.push(...check(schema.items, v, `${at}[${i}]`)));
  return errors;
}
const okFor = (schema, value, what) => assert.deepEqual(check(schema, value).slice(0, 5), [], what);
const jsonSchemaOf = (op, status = '200') => op.responses[status]?.content?.['application/json']?.schema;

/* ---------- the router ---------- */

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true, meta: {} }; },
  });
  return { prepare: (sql) => st(sql), batch: async (l) => Promise.all(l.map((s) => s.all())), sql: db };
}
function setup() {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('eurex.com')) return new Response(fixture('eurex-circulars.html'));
    if (url.includes('darksite.json')) return Response.json({ data: [{ brand: 'dbg', darksite: 'off' }, { brand: 'eurex', darksite: 'on', message: 'Wartung' }] });
    if (url.includes('query-index.json')) {
      return Response.json({
        data: [{
          path: '/dbg-de/x', title: 'X', description: 'd', image: '', lang: 'de', type: 'page', lastModified: 1796000000,
        }],
      });
    }
    return new Response('', { status: 404 });
  };
  const env = { ORIGINS, IMPORTS: d1(), DARKSITE_SHEET: 'https://main--dbg-com--moved-permanently.aem.live/darksite.json' };
  env.IMPORTS.sql.prepare(`INSERT INTO archive (path, last_modified, captured_at, title, sha, html, published_at)
    VALUES ('/dbg-de/x', 1796000000, '2026-12-01T10:00:00Z', 'X', 'abc123', '<html></html>', 1796000100)`).run();
  const call = (path, init) => worker.fetch(new Request(`https://eurex.goeslive.today${path}`, init), env, { waitUntil: () => {} });
  return { env, call };
}
/** a sample address for an operation: path parameters and required query parameters from their examples */
function sampleUrl({ path, op, item }) {
  const params = [...(item.parameters || []), ...(op.parameters || [])].map((p) => (p.$ref ? OPENAPI.components.parameters[p.$ref.split('/').pop()] : p));
  let url = path;
  const query = new URLSearchParams();
  params.forEach((p) => {
    assert.ok(p.example !== undefined, `${path}: parameter ${p.name} has an example`);
    if (p.in === 'path') url = url.replace(`{${p.name}}`, String(p.example));
    else if (p.in === 'query' && p.required) query.set(p.name, String(p.example));
  });
  return query.size ? `${url}?${query}` : url;
}

test('OpenAPI 3.1 with the router\'s public routes, all of them and nothing else', () => {
  assert.match(OPENAPI.openapi, /^3\.1\./);
  assert.ok(OPENAPI.info?.title && OPENAPI.info?.version);
  assert.deepEqual(OPENAPI.servers.map((s) => s.url).sort(), ['https://deutsche-boerse.goeslive.today', 'https://eurex.goeslive.today']);
  const described = operations().map((o) => `${o.method} ${o.path}`).sort();
  assert.deepEqual(described, [...PUBLIC_ROUTES].sort());
  ['/api/import', '/api/darksite/switch', '/api/approvals'].forEach((p) => assert.ok(!described.some((d) => d.includes(p)), `${p} is not public`));
  assert.equal(new Set(operations().map((o) => o.op.operationId)).size, operations().length, 'one operationId each');
  // explicitly public (no authentication) and licensed, as OpenAPI linters (Redocly recommended) want
  assert.deepEqual(OPENAPI.security, []);
  assert.ok(OPENAPI.info.license?.name);
});

test('every described route reaches a handler of the router; anything else is the router\'s 404', async () => {
  const { call } = setup();
  await operations().reduce((prev, o) => prev.then(async () => {
    const url = sampleUrl(o);
    const init = o.method === 'POST'
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o.op.requestBody.content['application/json'].example) }
      : undefined;
    const res = await call(url, init);
    const text = await res.text();
    assert.doesNotMatch(text, /no API at/, `${o.method} ${url} is not routed`);
  }), Promise.resolve());
  const none = await call('/api/no-such-route');
  assert.equal(none.status, 404);
  assert.match((await none.json()).message, /no API at/);
});

test('every object schema says whether other fields are allowed (so drift either way fails)', () => {
  const visit = (schema, at) => {
    if (!schema || typeof schema !== 'object') return;
    if (schema.$ref) return;
    if ([].concat(schema.type || []).includes('object')) assert.ok('additionalProperties' in schema, `${at}: additionalProperties`);
    Object.entries(schema.properties || {}).forEach(([k, s]) => visit(s, `${at}.${k}`));
    if (schema.items) visit(schema.items, `${at}[]`);
    if (typeof schema.additionalProperties === 'object') visit(schema.additionalProperties, `${at}{}`);
    (schema.anyOf || []).forEach((s, i) => visit(s, `${at}|${i}`));
  };
  Object.entries(OPENAPI.components.schemas).forEach(([name, s]) => visit(s, name));
});

test('every example matches its schema', () => {
  let examples = 0;
  operations().forEach(({ method, path, op }) => Object.entries(op.responses).forEach(([status, r]) => {
    const media = r.content?.['application/json'];
    if (!media?.example) return;
    examples += 1;
    okFor(media.schema, media.example, `${method} ${path} ${status} example`);
  }));
  assert.ok(examples >= 12, `${examples} examples`);
});

test('the real answers match the same schemas: the saved live answers and the Worker\'s own answers', async () => {
  const op = (id) => operations().find((o) => o.op.operationId === id).op;
  const saved = {
    getIndexSnapshot: 'index-DE0008469008-live.json',
    getIndexIntraday: 'index-DE0008469008-intraday-live.json',
    getIndexConstituents: 'index-DE0008469008-constituents-live.json',
    getFutures: 'eurex-futures-FDAX-live.json',
    searchInstruments: 'instruments-search-live.json',
    getSearchIndex: 'search-index-dbg-live.json',
    getContent: 'content-dbg-de-investor-relations-live.json',
  };
  Object.entries(saved).forEach(([id, file]) => okFor(jsonSchemaOf(op(id)), apiFixture(file), `${id}: ${file}`));
  const { call } = setup();
  const answer = async (path, init) => {
    const res = await call(path, init);
    return { res, body: /json/.test(res.headers.get('content-type')) ? await res.json() : await res.text() };
  };
  const news = await answer('/api/news?source=eurex-circulars&limit=3');
  assert.equal(news.res.status, 200);
  okFor(jsonSchemaOf(op('getNews')), news.body, 'news');
  const rss = await answer('/api/news.rss?source=eurex-circulars');
  assert.ok(op('getNewsRss').responses['200'].content[rss.res.headers.get('content-type').split(';')[0]], 'the RSS media type');
  const list = await answer('/api/archive?path=/dbg-de/x');
  const at = await answer('/api/archive?path=/dbg-de/x&at=2027-01-01T00:00:00Z');
  okFor(jsonSchemaOf(op('getArchive')), list.body, 'archive versions');
  okFor(jsonSchemaOf(op('getArchive')), at.body, 'archive at a time');
  const dark = await answer('/api/darksite');
  assert.equal(dark.res.status, 200);
  okFor(jsonSchemaOf(op('getDarksite')), dark.body, 'darksite');
  const gql = await answer('/api/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ pages(limit: 1) { total } }' }) });
  okFor(jsonSchemaOf(op('postGraphql')), gql.body, 'graphql');
  const bad = await answer('/api/graphql?query=%7B%20nope%20%7D');
  okFor(jsonSchemaOf(op('getGraphql'), '400'), bad.body, 'graphql 400');
  const sdl = await answer('/api/graphql/schema');
  assert.match(sdl.body, /^type Query \{/m);
  assert.ok(op('getGraphqlSchema').responses['200'].content['text/plain']);
  // order 100: the publish event feed (no log keys in this setup: its JSON shape is checked in
  // dbg-edge-changes.test.mjs with a log; here the error answer and the described media types)
  assert.ok(op('getChanges').responses['200'].content['application/json'].schema);
  assert.ok(op('getChangesAtom').responses['200'].content['application/atom+xml']);
  // order 104: the status answer (no runs yet in this setup: every check unknown)
  const status = await answer('/api/status');
  assert.equal(status.res.status, 200);
  okFor(jsonSchemaOf(op('getStatus')), status.body, 'status');
  const err = await answer('/api/news?source=nope');
  okFor({ $ref: '#/components/schemas/Error' }, err.body, 'error');
});

test('GET /api/openapi.json serves the description, cached, with CORS, counted as "other"', async () => {
  const { call } = setup();
  const res = await call('/api/openapi.json');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.match(res.headers.get('cache-control'), /public, max-age=300/);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await res.json(), JSON.parse(JSON.stringify(OPENAPI)));
  assert.equal(routeGroup(new URL('https://eurex.goeslive.today/api/openapi.json'), 'GET'), 'other');
});

test('page-as-JSON: an encoded slash (%2F, as OpenAPI viewers send it) is a slash', async () => {
  const pages = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    pages.push(new URL(url).pathname);
    return new Response('<html><head><title>T</title></head><body><main><div><p>x</p></div></main></body></html>', { headers: { 'content-type': 'text/html' } });
  };
  const env = { ORIGINS };
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content/dbg-de%2Finvestor-relations'), env, { waitUntil: () => {} });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).path, '/dbg-de/investor-relations');
  assert.deepEqual(pages.filter((p) => p !== '/language-map.json'), ['/dbg-de/investor-relations'], 'the page (and, since order 134, the language map)');
  const sneaky = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content/dbg-de%2F..%2Fdrafts'), env, { waitUntil: () => {} });
  assert.equal(sneaky.status, 404, 'no way around the .. check');
});
