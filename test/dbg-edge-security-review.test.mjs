/* order 118: security and robustness review of the dbg-edge Worker's public surface (docs/security-review.md) */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { ALLOWED_UPSTREAMS, allowedUpstream, outbound } from '../tools/workers/dbg-edge/src/outbound.js';
import { safePagePath } from '../tools/workers/dbg-edge/src/paths.js';
import { sameSecret, bearerOk } from '../tools/workers/dbg-edge/src/secrets.js';
import { upstream } from '../tools/workers/dbg-edge/src/api/http.js';
import { scheduleRows } from '../tools/workers/dbg-edge/src/schedule.js';
import { execute, limitErrors, queryCost } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

const SRC = new URL('../tools/workers/dbg-edge/src/', import.meta.url).pathname;
const sources = () => {
  const out = [];
  const walk = (d) => readdirSync(d).forEach((n) => {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (n.endsWith('.js')) out.push([p.slice(SRC.length), readFileSync(p, 'utf8')]);
  });
  walk(SRC);
  return out;
};
const code = (text) => text.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const HOST = 'https://deutsche-boerse.goeslive.today';

/* ---------- outbound fetches: one allowlist ---------- */

test('allowedUpstream: the intended upstreams only; the admin API only for dbg-com and dbg-eurex', () => {
  ['https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases', 'https://www.eurex.com/ex-en/find/circulars/1720!search?pageNum=1',
    'https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Tradable-Instruments-Xetra/Downloads',
    'https://main--dbg-com--moved-permanently.aem.live/query-index.json', 'https://main--dbg-eurex--moved-permanently.aem.page/x',
    'https://admin.hlx.page/status/moved-permanently/dbg-com/main/dbg-de', 'https://admin.hlx.page/log/moved-permanently/dbg-eurex/main?from=x',
    'https://admin.da.live/source/moved-permanently/dbg-com/dbg-de/x.html',
    'https://ims-na1.adobelogin.com/ims/token/v3', 'https://deutsche-boerse.goeslive.today/dbg-de', 'https://eurex.goeslive.today/ex-en']
    .forEach((u) => assert.equal(allowedUpstream(u), true, u));
  ['https://evil.example/x', 'https://www.deutsche-boerse.com.evil.example/x', 'https://www.eurex.com@evil.example/',
    'http://www.deutsche-boerse.com/x', 'https://127.0.0.1/', 'https://localhost/', 'https://169.254.169.254/latest/meta-data',
    'https://admin.hlx.page/status/moved-permanently/other-site/main/x', 'https://admin.hlx.page/status/aemcoder/baa7a5a1/main/x',
    'https://admin.hlx.page/status/moved-permanently/dbg-com/main/%2e%2e/%2e%2e/%2e%2e/other/main/x',
    'https://admin.da.live/source/moved-permanently/other-site/x.html', 'https://admin.da.live/config/moved-permanently/dbg-com/',
    'https://admin.da.live/source/moved-permanently/dbg-com/%2e%2e/other-site/x.html',
    'https://main--other--moved-permanently.aem.live/', 'file:///etc/passwd', 'not a url']
    .forEach((u) => assert.equal(allowedUpstream(u), false, u));
  assert.ok(ALLOWED_UPSTREAMS.length >= 8);
});

test('every outbound fetch of the Worker goes through outbound()', () => {
  // docs-bundle.js is generated data (order 125: it holds the headless example's source as text)
  const direct = sources().filter(([name]) => name !== 'outbound.js' && name !== 'api/docs-bundle.js')
    .flatMap(([name, text]) => code(text).split('\n').filter((l) => /(^|[^.\w])fetch\(/.test(l)).map((l) => `${name}: ${l.trim()}`));
  assert.deepEqual(direct, [], 'no direct fetch( outside outbound.js');
});

test('outbound: refuses other hosts without fetching; follows a redirect only to an allowed upstream', async () => {
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    calls.push(url);
    if (url === 'https://www.eurex.com/ex-en/a') return new Response(null, { status: 302, headers: { location: '/ex-en/b' } });
    if (url === 'https://www.eurex.com/ex-en/b') return new Response('ok');
    if (url === 'https://www.deutsche-boerse.com/x') return new Response(null, { status: 301, headers: { location: 'https://evil.example/steal' } });
    return new Response('?');
  };
  await assert.rejects(outbound('https://evil.example/x'), /not an allowed upstream: evil\.example/);
  assert.deepEqual(calls, [], 'nothing fetched');
  assert.equal(await (await outbound('https://www.eurex.com/ex-en/a')).text(), 'ok');
  await assert.rejects(outbound('https://www.deutsche-boerse.com/x'), /not an allowed upstream: evil\.example/);
  assert.ok(!calls.includes('https://evil.example/steal'));
  const manual = await outbound('https://www.deutsche-boerse.com/x', { redirect: 'manual' });
  assert.equal(manual.status, 301, 'redirect: manual is passed on as it is (the page proxy)');
  await assert.rejects(upstream('https://www.deutsche-boerse.com/x', 60), (e) => e.status === 502 && !/steal/.test(e.message), 'upstream(): a 502, no foreign URL');
});

/* ---------- inputs: page paths ---------- */

test('safePagePath: one normalised page path, or null for traversal, other hosts, odd characters, very long values', () => {
  assert.equal(safePagePath('/dbg-de/investor-relations'), '/dbg-de/investor-relations');
  assert.equal(safePagePath('dbg-en/about-us/'), '/dbg-en/about-us');
  assert.equal(safePagePath('/dbg-de%2Finvestor-relations'), '/dbg-de/investor-relations', 'an encoded slash is a slash');
  assert.equal(safePagePath('/dbg-de/über-uns'), '/dbg-de/über-uns', 'letters of any script');
  assert.equal(safePagePath('/'), '/');
  ['/%2e%2e/%2e%2e/api/status', '/dbg-de/../x', '/dbg-de/./x', '/dbg-de/%2E%2e/x', '/.%2e/x', '/dbg-de/%252e%252e/x',
    '//evil.example/x', 'https://evil.example/x', '/dbg-de\\x', '/dbg-de/x?y=1', '/dbg-de/x#y', '/dbg-de/\u0000x',
    '/dbg-de/‮x', '/dbg-de/​x', '/dbg-de/%ZZ', `/${'a'.repeat(600)}`, '', null, 42]
    .forEach((p) => assert.equal(safePagePath(p), null, JSON.stringify(p)));
});

test('GraphQL page(path:): an encoded traversal reaches no other route (it did: /%2e%2e/%2e%2e/api/status)', async () => {
  const calls = [];
  const call = async (path) => {
    calls.push(path);
    if (path === '/api/search-index.json') return { status: 200, body: { items: [] }, meta: {} };
    return { status: 404, body: { error: 'not-found' }, meta: {} };
  };
  for (const p of ['/%2e%2e/%2e%2e/api/status', '/dbg-de/%2E%2e/%2e%2e/api/news', '/dbg-de/../../api/changes']) {
    // eslint-disable-next-line no-await-in-loop
    const r = await execute({ query: `{ page(path: ${JSON.stringify(p)}) { title } }` }, { resolvers, call });
    assert.equal(r.data.page, null, p);
  }
  assert.deepEqual([...new Set(calls)], ['/api/search-index.json'], 'only the index was read');
});

test('GraphQL in-process calls: a path the URL parser would change is refused (defence in depth)', async () => {
  globalThis.fetch = async () => Response.json({ data: [] });
  const res = await worker.fetch(new Request(`${HOST}/api/graphql`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ page(path: "/dbg-de/%2e%2e/%2e%2e/api/status") { title } }' }),
  }), { ORIGINS }, { waitUntil: () => {} });
  const body = await res.json();
  assert.equal(body.data.page, null);
  assert.ok(!JSON.stringify(body).includes('non-nullable'), 'no answer of another route');
});

test('GET /api/content: traversal and long paths are 404/414 JSON without an upstream fetch', async () => {
  const calls = [];
  globalThis.fetch = async (input) => { calls.push(typeof input === 'string' ? input : input.url); return new Response('<main></main>'); };
  const get = async (path) => worker.fetch(new Request(`${HOST}${path}`), { ORIGINS }, { waitUntil: () => {} });
  for (const p of ['/api/content/dbg-de/%252e%252e/drafts/x', '/api/content/dbg-de%2F..%2Fdrafts%2Fx', '/api/content/x/%E2%80%AEy']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await get(p);
    assert.equal(res.status, 404, p);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await res.json()).error, 'not-found');
  }
  const long = await get(`/api/content/${'a'.repeat(3000)}`);
  assert.equal(long.status, 414);
  assert.equal((await long.json()).error, 'too-long');
  assert.deepEqual(calls, []);
});

test('the schedule sheet: an encoded traversal is an error row, not an admin path', () => {
  const rows = scheduleRows({ data: [{ path: '/%2e%2e/%2e%2e/%2e%2e/other/main/x', 'publish at': '2026-12-24 10:00' }, { path: '/dbg-de/x', 'publish at': '2026-12-24 10:00' }] });
  assert.match(rows[0].error, /path/);
  assert.equal(rows[1].error, null);
});

test('very long query values: 414 JSON before any work (GraphQL keeps its own 8,000-character rule)', async () => {
  globalThis.fetch = async () => new Response('');
  const res = await worker.fetch(new Request(`${HOST}/api/news?source=dbg-press&tag=${'x'.repeat(3000)}`), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(res.status, 414);
  assert.deepEqual(Object.keys(await res.json()).sort(), ['error', 'message']);
});

/* ---------- GraphQL: request size, batching, aliases, fragments, variables, introspection ---------- */

const gql = (body, init = {}) => worker.fetch(new Request(`${HOST}/api/graphql`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body, ...init,
}), { ORIGINS }, { waitUntil: () => {} });

test('GraphQL: a body over 64 KB is 413, variables over 8,000 characters 400, a batch (array) 400; all JSON', async () => {
  globalThis.fetch = async () => Response.json({ data: [] });
  const big = await gql(JSON.stringify({ query: '{ pages(limit: 1) { total } }', pad: 'x'.repeat(70000) }));
  assert.equal(big.status, 413);
  assert.equal((await big.json()).errors[0].message, 'The request body is larger than 65536 bytes');
  const vars = await gql(JSON.stringify({ query: 'query ($t: [String!]) { instruments(type: $t, limit: 1) { total } }', variables: { t: Array.from({ length: 2000 }, (_, i) => `t${i}`) } }));
  assert.equal(vars.status, 400);
  assert.match((await vars.json()).errors[0].message, /variables are longer than 8000 characters/);
  const batch = await gql(JSON.stringify([{ query: '{ pages(limit: 1) { total } }' }, { query: '{ pages(limit: 1) { total } }' }]));
  assert.equal(batch.status, 400);
  assert.equal((await batch.json()).data, undefined, 'no batching: nothing ran');
});

test('GraphQL limits hold through aliases, fragments, variables and introspection', () => {
  const six = `{ ${[1, 2, 3, 4, 5, 6].map((i) => `a${i}: page(path: "/x") { title }`).join(' ')} }`;
  assert.match(limitErrors(six).join(), /Too many root fields: 6/);
  const viaFragment = 'query { ...F } fragment F on Query { a: news(limit: 300, source: DBG_PRESS) { total } b: news(limit: 300, source: EUREX_NEWS) { total } }';
  assert.match(limitErrors(viaFragment).join(), /costs 602/);
  assert.equal(queryCost({ query: viaFragment }), 602, 'the rate limit counts it too');
  assert.match(limitErrors('query ($n: Int) { pages(limit: $n) { total } }', { n: 101 }).join(), /the limit is 100 \(found 101\)/);
  let deep = 'name';
  for (let i = 0; i < 6; i += 1) deep = `fields { type { ofType { fields { type { ${deep} } } } } }`;
  // introspection is outside the depth rule; graphql-js's own MaxIntrospectionDepthRule bounds it
  return execute({ query: `{ __schema { types { ${deep} } } }` }, { resolvers, call: async () => ({}) })
    .then((r) => assert.match(r.errors?.[0]?.message || '', /Maximum introspection depth exceeded/));
});

/* ---------- errors ---------- */

test('errors: an unexpected failure is "internal error" in GraphQL and a JSON 500 elsewhere, never a stack or message of the runtime', async () => {
  const call = async () => { throw new TypeError("Cannot read properties of undefined (reading 'items')"); };
  const r = await execute({ query: '{ pages(limit: 1) { total } }' }, { resolvers, call });
  assert.deepEqual(r.errors.map((e) => [e.message, e.extensions?.code]), [['internal error', 'internal']]);
  // a failure nothing below catches (here: reading a binding throws)
  const env = { ORIGINS, DARKSITE_SHEET: 'https://main--dbg-com--moved-permanently.aem.live/darksite.json' };
  Object.defineProperty(env, 'IMPORTS', { get() { throw new Error('D1_ERROR: no such table: darksite_switch at /src/darksite.js:203'); } });
  const res = await worker.fetch(new Request(`${HOST}/api/darksite`), env, { waitUntil: () => {} });
  assert.equal(res.status, 500);
  assert.match(res.headers.get('content-type'), /application\/json/);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text), { error: 'internal', message: 'internal error' });
  assert.ok(!/D1_ERROR|darksite\.js|at \//.test(text));
});

/* ---------- token routes ---------- */

test('sameSecret and bearerOk: constant-time comparison (digests), refused without a token or with a wrong one', async () => {
  assert.equal(await sameSecret('s3cret-token', 's3cret-token'), true);
  assert.equal(await sameSecret('s3cret-tokem', 's3cret-token'), false);
  assert.equal(await sameSecret('s3cret', 's3cret-token'), false, 'other length');
  assert.equal(await sameSecret('', ''), false, 'no secret configured: never equal');
  assert.equal(await sameSecret(null, 'x'), false);
  const req = (auth) => new Request('https://x/', { headers: auth ? { authorization: auth } : {} });
  assert.equal(await bearerOk(req('Bearer t0ken'), 't0ken'), true);
  assert.equal(await bearerOk(req('Bearer t0ke'), 't0ken'), false);
  assert.equal(await bearerOk(req('t0ken'), 't0ken'), false);
  assert.equal(await bearerOk(req(null), 't0ken'), false);
  assert.equal(await bearerOk(req('Bearer '), ''), false);
});

test('no token is compared with === or logged anywhere in the Worker', () => {
  const plain = sources().flatMap(([name, text]) => code(text).split('\n')
    .filter((l) => /===\s*`Bearer \$\{|!==\s*`Bearer \$\{|get\('cf-webhook-auth'\)\s*===/.test(l)).map((l) => `${name}: ${l.trim()}`));
  assert.deepEqual(plain, []);
  const logged = sources().flatMap(([name, text]) => code(text).split('\n')
    .filter((l) => /console\.(log|error|warn|info)\(/.test(l) && /\b[A-Z_]*(TOKEN|KEY)\b|authorization|cookie|\.headers\b|access_token|id_token/.test(l)).map((l) => `${name}: ${l.trim()}`));
  assert.deepEqual(logged, []);
});

test('the token routes refuse without the token, and with a wrong one (JSON, no-store)', async () => {
  const env = {
    ORIGINS, IMPORT_TOKEN: 'right-token', DARKSITE_TOKEN: 'dark-token', IMPORTS: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) }) }) }, DARKSITE_SHEET: 'https://main--dbg-com--moved-permanently.aem.live/darksite.json', ADMIN_API_KEY: 'k', OVERLAY_TOKEN: 'o',
  };
  const send = (path, auth, method = 'POST') => worker.fetch(new Request(`${HOST}${path}`, { method, headers: auth ? { authorization: auth } : {} }), env, { waitUntil: () => {} });
  for (const auth of [null, 'Bearer wrong-token', 'Bearer right-toke', 'right-token']) {
    /* eslint-disable no-await-in-loop */
    const imp = await send('/api/import/eqs', auth);
    assert.equal(imp.status, 401, `import ${auth}`);
    assert.equal(imp.headers.get('cache-control'), 'no-store');
    const dark = await send('/api/darksite/switch?brand=dbg', auth);
    assert.equal(dark.status, 401, `darksite ${auth}`);
    const appr = await send('/api/import/approvals', auth, 'GET');
    assert.equal(appr.status, 401, `approvals ${auth}`);
    /* eslint-enable no-await-in-loop */
  }
});
