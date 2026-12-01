/* order 96: rate limits for the public APIs (Workers Rate Limiting binding), per client and group */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { signSession } from '../tools/workers/dbg-edge/src/gate.js';
import {
  routeGroup, clientKey, exempt, LIMITS_PER_MINUTE,
} from '../tools/workers/dbg-edge/src/ratelimit.js';
import { queryCost } from '../tools/workers/dbg-edge/src/api/graphql.js';

const G = 'https://deutsche-boerse.goeslive.today';
const u = (path) => new URL(`${G}${path}`);

test('routeGroup: GraphQL, search, news, content and other API reads; pages and the webhook have none', () => {
  assert.equal(routeGroup(u('/api/graphql'), 'POST'), 'graphql');
  assert.equal(routeGroup(u('/api/graphql?query=%7B%7D'), 'GET'), 'graphql');
  assert.equal(routeGroup(u('/api/instruments/search?q=dax'), 'GET'), 'search');
  assert.equal(routeGroup(u('/api/news?source=dbg-press'), 'GET'), 'news');
  assert.equal(routeGroup(u('/api/news.rss'), 'GET'), 'news');
  assert.equal(routeGroup(u('/api/content/dbg-de/investor-relations'), 'GET'), 'content');
  assert.equal(routeGroup(u('/api/search-index.json'), 'GET'), 'content');
  assert.equal(routeGroup(u('/api/market/index/DE0008469008'), 'GET'), 'other');
  assert.equal(routeGroup(u('/api/graphql/schema'), 'GET'), 'other');
  assert.equal(routeGroup(u('/api/darksite'), 'GET'), 'other');
  assert.equal(routeGroup(u('/api/import/runs'), 'GET'), 'other', 'without the token or a session it counts');
  assert.equal(routeGroup(u('/api/darksite/switch?brand=dbg'), 'POST'), null, 'the dark-site webhook is never limited');
  assert.equal(routeGroup(u('/dbg-de/investor-relations'), 'GET'), null, 'pages are never limited');
  assert.equal(routeGroup(u('/'), 'GET'), null);
  assert.equal(routeGroup(u('/api/graphql'), 'OPTIONS'), null, 'preflights are not counted');
});

test('clientKey: group and client address; an IPv6 client by its /64 network', () => {
  const req = (ip) => new Request(`${G}/api/news`, { headers: ip ? { 'cf-connecting-ip': ip } : {} });
  assert.equal(clientKey(req('203.0.113.7'), 'news'), 'news:203.0.113.7');
  assert.equal(clientKey(req('2001:db8:abcd:12:1:2:3:4'), 'graphql'), 'graphql:2001:db8:abcd:12::/64');
  assert.equal(clientKey(req('2001:DB8:ABCD:0012::9'), 'graphql'), 'graphql:2001:db8:abcd:12::/64', 'the same /64, any spelling');
  assert.equal(clientKey(req('2001:db8::1'), 'search'), 'search:2001:db8:0:0::/64', 'a :: inside the first four groups');
  assert.equal(clientKey(req(null), 'other'), 'other:unknown');
});

test('queryCost: the weight of a GraphQL request is its computed cost (at least 1)', () => {
  assert.equal(queryCost({ query: '{ pages(limit: 4) { total } }' }), 5);
  assert.equal(queryCost({ query: '{ pages { total } }' }), 21, 'the default limit 20');
  assert.equal(queryCost({ query: 'query ($n: Int) { news(limit: $n) { items { title } } }', variables: { n: 49 } }), 50);
  const big = `{ ${[0, 1, 2, 3, 4].map((i) => `i${i}: instruments(limit: 99) { total }`).join(' ')} }`;
  assert.equal(queryCost({ query: big }), 500);
  assert.equal(queryCost({ query: '{ __schema { types { name } } }' }), 1, 'introspection costs the minimum');
  assert.equal(queryCost({ query: '{ pages( }' }), 1, 'not even parseable: 1');
  assert.equal(queryCost({}), 1);
  assert.equal(queryCost({ query: 'query A { pages(limit: 1) { total } } query B { pages(limit: 9) { total } }', operationName: 'B' }), 10);
});

const KEY = 'gate-cookie-key';
const session = async (user) => `dbg_gate=${await signSession({ user, exp: Math.floor(Date.now() / 1000) + 3600 }, KEY)}`;

test('exempt: the import token and signed-in approvers; nobody else', async () => {
  const env = { IMPORT_TOKEN: 'import-token', GATE_COOKIE_KEY: KEY, APPROVERS: 'benp@adobe.com, lead@example.com' };
  const req = (headers) => new Request(`${G}/api/news`, { headers });
  assert.equal(await exempt(req({ authorization: 'Bearer import-token' }), env), true);
  assert.equal(await exempt(req({ cookie: await session('lead@example.com') }), env), true);
  assert.equal(await exempt(req({ cookie: await session('visitor@example.com') }), env), false, 'signed in, but not an approver');
  assert.equal(await exempt(req({ authorization: 'Bearer wrong' }), env), false);
  assert.equal(await exempt(req({ cookie: 'dbg_gate=forged.value' }), env), false);
  assert.equal(await exempt(req({}), env), false);
});

test('limits per client and minute: generous for people and the readiness check', () => {
  assert.deepEqual(Object.keys(LIMITS_PER_MINUTE).sort(), ['content', 'graphql', 'news', 'other', 'search']);
  Object.values(LIMITS_PER_MINUTE).forEach((n) => assert.ok(n >= 300, 'at least 5 requests a second'));
  assert.ok(LIMITS_PER_MINUTE.graphql >= 2 * 500, 'two of the most expensive queries a minute');
});

/** a stand-in for the Rate Limiting binding: `limit` units per key, counts every call */
function limiter(limit) {
  const used = new Map();
  const calls = [];
  return {
    calls,
    limit: async ({ key, delta = 1 }) => {
      calls.push({ key, delta });
      const next = (used.get(key) || 0) + delta;
      used.set(key, next);
      return { success: next <= limit };
    },
  };
}

function setup(limits = {}) {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('/query-index.json')) return Response.json({ data: [{ path: '/dbg-de/x', title: 'X', lang: 'de', lastModified: 1796000000 }] });
    if (url.includes('aem.live')) return new Response('<html><head></head><body><main><p>page</p></main></body></html>', { headers: { 'content-type': 'text/html' } });
    return new Response('', { status: 404 });
  };
  const rl = {
    graphql: limiter(limits.graphql ?? 30),
    search: limiter(limits.search ?? 2),
    news: limiter(limits.news ?? 2),
    content: limiter(limits.content ?? 2),
    other: limiter(limits.other ?? 2),
  };
  const env = {
    ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
    IMPORT_TOKEN: 'import-token',
    GATE_COOKIE_KEY: KEY,
    APPROVERS: 'lead@example.com',
    RL_GRAPHQL: rl.graphql,
    RL_SEARCH: rl.search,
    RL_NEWS: rl.news,
    RL_CONTENT: rl.content,
    RL_OTHER: rl.other,
  };
  const call = (path, init = {}) => worker.fetch(new Request(`${G}${path}`, {
    ...init, headers: { 'cf-connecting-ip': '198.51.100.9', ...(init.headers || {}) },
  }), env, { waitUntil: () => {} });
  return { env, rl, call };
}
const gql = (query) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) });

test('GraphQL: each request counts with its cost; over the limit 429 with Retry-After and the API error shape', async () => {
  const { rl, call } = setup({ graphql: 30 });
  const first = await call('/api/graphql', gql('{ pages { total } }'));
  assert.equal(first.status, 200);
  assert.deepEqual(rl.graphql.calls, [{ key: 'graphql:198.51.100.9', delta: 21 }]);
  const cheap = await call('/api/graphql', gql('{ pages(limit: 4) { total } }'));
  assert.equal(cheap.status, 200, '21 + 5 = 26, within 30');
  const over = await call('/api/graphql', gql('{ pages { total } }'));
  assert.equal(over.status, 429);
  assert.match(over.headers.get('retry-after'), /^\d+$/);
  assert.equal(over.headers.get('access-control-allow-origin'), '*');
  assert.match(over.headers.get('access-control-expose-headers') || '', /retry-after/i);
  assert.equal(over.headers.get('cache-control'), 'no-store');
  const body = await over.json();
  assert.equal(body.error, 'rate-limited');
  assert.match(body.message, /too many/i);
  assert.equal(rl.search.calls.length + rl.news.calls.length + rl.content.calls.length + rl.other.calls.length, 0, 'only the GraphQL group counted');
});

test('the groups count separately; pages, the webhook and preflights are never counted', async () => {
  const { rl, call } = setup({ content: 1 });
  assert.equal((await call('/api/search-index.json')).status, 200);
  assert.equal((await call('/api/search-index.json')).status, 429);
  assert.notEqual((await call('/api/graphql', gql('{ pages(limit: 1) { total } }'))).status, 429, 'GraphQL has its own budget');
  const before = Object.values(rl).reduce((n, l) => n + l.calls.length, 0);
  assert.notEqual((await call('/dbg-de/investor-relations')).status, 429);
  assert.notEqual((await call('/api/darksite/switch?brand=dbg', { method: 'POST' })).status, 429);
  assert.equal((await call('/api/news', { method: 'OPTIONS' })).status, 204);
  assert.equal(Object.values(rl).reduce((n, l) => n + l.calls.length, 0), before, 'none of them asked the limiter');
});

test('the import token and signed-in approvers are never limited', async () => {
  const { rl, call } = setup({ other: 0, content: 0 });
  assert.notEqual((await call('/api/import/runs', { headers: { authorization: 'Bearer import-token' } })).status, 429);
  assert.notEqual((await call('/api/search-index.json', { headers: { cookie: await session('lead@example.com') } })).status, 429);
  assert.equal(rl.other.calls.length + rl.content.calls.length, 0);
  assert.equal((await call('/api/search-index.json', { headers: { cookie: await session('visitor@example.com') } })).status, 429);
});

test('without the binding, or when it fails, requests are answered (the limiter never takes the APIs down)', async () => {
  const { env, call } = setup();
  delete env.RL_CONTENT;
  assert.equal((await call('/api/search-index.json')).status, 200);
  env.RL_CONTENT = { limit: async () => { throw new Error('rate limiter unavailable'); } };
  assert.equal((await call('/api/search-index.json')).status, 200);
});

test('wrangler.toml has one binding per group with the limits of LIMITS_PER_MINUTE (60 s)', async () => {
  const { readFileSync } = await import('node:fs');
  const toml = readFileSync(new URL('../tools/workers/dbg-edge/wrangler.toml', import.meta.url), 'utf8');
  const blocks = [...toml.matchAll(/\[\[ratelimits\]\]\s*name = "(RL_\w+)"\s*namespace_id = "(\d+)"\s*simple = \{ limit = (\d+), period = (\d+) \}/g)]
    .map(([, name, id, limit, period]) => ({ name, id, limit: Number(limit), period: Number(period) }));
  const want = Object.entries(LIMITS_PER_MINUTE).map(([group, limit]) => ({ name: `RL_${group.toUpperCase()}`, limit, period: 60 }));
  // the probe (order 96, temporary) is tiny and only for requests that ask for it
  const probe = blocks.find((b) => b.name === 'RL_PROBE');
  if (probe) assert.deepEqual([probe.limit, probe.period], [5, 10]);
  assert.deepEqual(blocks.filter((b) => b.name !== 'RL_PROBE').map(({ name, limit, period }) => ({ name, limit, period })).sort((a, b) => a.name.localeCompare(b.name)), want.sort((a, b) => a.name.localeCompare(b.name)));
  assert.equal(new Set(blocks.map((b) => b.id)).size, blocks.length, 'a namespace each');
});

test('x-rate-limit names group, weight and state on every counted API answer (live diagnosis)', async () => {
  const { env, call } = setup({ graphql: 30, news: 5 });
  const counted = await call('/api/graphql', gql('{ pages { total } }'));
  assert.equal(counted.headers.get('x-rate-limit'), 'graphql; cost=21; counted');
  const over = await call('/api/graphql', gql('{ pages { total } }'));
  assert.equal(over.headers.get('x-rate-limit'), 'graphql; cost=21; over');
  assert.equal((await call('/api/search-index.json')).headers.get('x-rate-limit'), 'content; cost=1; counted');
  const exemptOne = await call('/api/search-index.json', { headers: { authorization: 'Bearer import-token' } });
  assert.equal(exemptOne.headers.get('x-rate-limit'), 'content; cost=1; exempt');
  delete env.RL_CONTENT;
  assert.equal((await call('/api/search-index.json')).headers.get('x-rate-limit'), 'content; cost=1; no-binding');
  env.RL_CONTENT = { limit: async () => { throw new TypeError('bad delta'); } };
  assert.equal((await call('/api/search-index.json')).headers.get('x-rate-limit'), 'content; cost=1; failed:TypeError');
  assert.equal((await call('/dbg-de/investor-relations')).headers.get('x-rate-limit'), null, 'pages carry none');
});

test('the probe: with x-rate-limit-probe: 1 a request counts only against RL_PROBE, under a key of its own', async () => {
  const { env, rl, call } = setup({ graphql: 1000 });
  env.RL_PROBE = limiter(5);
  const probe = (query) => call('/api/graphql', { ...gql(query), headers: { 'content-type': 'application/json', 'x-rate-limit-probe': '1' } });
  const first = await probe('{ pages(limit: 2) { total } }');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-rate-limit'), 'graphql; cost=3; counted; probe');
  assert.equal((await probe('{ pages(limit: 2) { total } }')).status, 429, '3 + 3 > 5');
  assert.deepEqual(env.RL_PROBE.calls, [{ key: 'probe:graphql:198.51.100.9', delta: 3 }, { key: 'probe:graphql:198.51.100.9', delta: 3 }]);
  assert.equal(rl.graphql.calls.length, 0, 'the real counter is not touched');
  assert.equal((await call('/api/graphql', gql('{ pages(limit: 2) { total } }'))).status, 200, 'without the header the real limit applies');
  assert.equal(rl.graphql.calls.length, 1);
  delete env.RL_PROBE;
  const noProbe = await probe('{ pages(limit: 2) { total } }');
  assert.equal(noProbe.headers.get('x-rate-limit'), 'graphql; cost=3; counted', 'no probe binding: the real limit');
});

test('the deploy uses a pinned wrangler that supports delta in production (4.157.0 or later)', async () => {
  const { readFileSync } = await import('node:fs');
  const flow = readFileSync(new URL('../.github/workflows/deploy-dbg-edge.yaml', import.meta.url), 'utf8');
  const m = /npx -y wrangler@(\d+)\.(\d+)\.(\d+) deploy/.exec(flow);
  assert.ok(m, 'an exact wrangler version');
  const [major, minor] = [Number(m[1]), Number(m[2])];
  assert.ok(major > 4 || (major === 4 && minor >= 157), `wrangler ${m[1]}.${m[2]}.${m[3]}`);
});
