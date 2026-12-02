/* order 122: conditional requests for the JSON, Atom and RSS answers (ETag, If-None-Match, 304) */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { etagFor, matchesEtag } from '../tools/workers/dbg-edge/src/api/conditional.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const HOST = 'https://deutsche-boerse.goeslive.today';

test('etagFor: a weak ETag of the body; the time of reading (meta.asOf, meta.tookMs, an RSS lastBuildDate) does not count', async () => {
  const a = await etagFor(JSON.stringify({ items: [1, 2], meta: { source: 's', asOf: '2026-12-02T01:00:00Z', tookMs: 12 } }), 'application/json; charset=utf-8');
  const b = await etagFor(JSON.stringify({ items: [1, 2], meta: { source: 's', asOf: '2026-12-02T01:05:00Z', tookMs: 840 } }), 'application/json');
  const c = await etagFor(JSON.stringify({ items: [1, 2, 3], meta: { source: 's', asOf: '2026-12-02T01:00:00Z', tookMs: 12 } }), 'application/json');
  assert.match(a, /^W\/"[A-Za-z0-9_-]{22}"$/);
  assert.equal(a, b, 'the same data read at another time');
  assert.notEqual(a, c);
  const stale = await etagFor(JSON.stringify({ items: [1, 2], meta: { source: 's', asOf: 'x', tookMs: 1, stale: true } }), 'application/json');
  assert.notEqual(a, stale, 'a stale answer is another representation');
  const rss = (d) => `<rss><channel><title>T</title><lastBuildDate>${d}</lastBuildDate><item><title>A</title></item></channel></rss>`;
  assert.equal(await etagFor(rss('Wed, 02 Dec 2026 01:00:00 GMT'), 'application/rss+xml'), await etagFor(rss('Wed, 02 Dec 2026 01:07:00 GMT'), 'application/rss+xml'));
  assert.equal(await etagFor('<feed><updated>x</updated></feed>', 'application/atom+xml').then((e) => e.startsWith('W/"')), true);
  assert.equal(await etagFor('not json', 'application/json').then((e) => e.startsWith('W/"')), true, 'a body that is not JSON is hashed as it is');
});

test('etagFor: the default window of /api/changes (since: 24 hours ago, moving every second) does not count; its items do', async () => {
  const body = (since, items) => JSON.stringify({ since, truncated: false, items, meta: { source: 's', asOf: since, tookMs: 3 } });
  const one = await etagFor(body('2026-12-01T01:39:07.120Z', [{ path: '/a' }]), 'application/json');
  assert.equal(one, await etagFor(body('2026-12-01T01:39:10.554Z', [{ path: '/a' }]), 'application/json'), 'found live: two requests 3 s apart had two ETags');
  assert.notEqual(one, await etagFor(body('2026-12-01T01:39:10.554Z', [{ path: '/a' }, { path: '/b' }]), 'application/json'));
});

test('matchesEtag: If-None-Match with weak comparison, lists and *', () => {
  const e = 'W/"abc"';
  assert.equal(matchesEtag('W/"abc"', e), true);
  assert.equal(matchesEtag('"abc"', e), true, 'weak comparison');
  assert.equal(matchesEtag('"x", W/"abc" , "y"', e), true);
  assert.equal(matchesEtag('*', e), true);
  assert.equal(matchesEtag('"abd"', e), false);
  assert.equal(matchesEtag('', e), false);
  assert.equal(matchesEtag(null, e), false);
});

function fakeWww() {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('query-index.json')) return Response.json({ data: [] });
    if (url.includes('press-releases')) return new Response(fixture('dbg-press-en.html'));
    return new Response('', { status: 404 });
  };
}
const store = () => {
  const m = new Map();
  return { match: async (id) => m.get(String(id))?.clone(), put: async (id, res) => { m.set(String(id), res.clone()); } };
};

test('GET and HEAD /api/news: ETag on 200, 304 for If-None-Match, through the news cache; Cache-Control as before; CORS exposes ETag', async () => {
  fakeWww();
  const env = { ORIGINS, NEWS_CACHE: store() };
  const send = (method, path, headers = {}) => worker.fetch(new Request(`${HOST}${path}`, { method, headers }), env, { waitUntil: () => {} });
  const first = await send('GET', '/api/news?source=dbg-press&lang=en&limit=5');
  assert.equal(first.status, 200);
  const etag = first.headers.get('etag');
  assert.match(etag, /^W\/"/);
  assert.match(first.headers.get('cache-control'), /^public, max-age=\d+$/);
  assert.match(first.headers.get('access-control-expose-headers'), /etag/i);
  assert.match(first.headers.get('access-control-expose-headers'), /x-rate-limit/i);
  await first.text();
  const again = await send('GET', '/api/news?source=dbg-press&lang=en&limit=5', { 'if-none-match': etag });
  assert.equal(again.status, 304, 'the answer from the news cache, unchanged');
  assert.equal(await again.text(), '');
  assert.equal(again.headers.get('etag'), etag);
  assert.equal(again.headers.get('cache-control'), first.headers.get('cache-control'));
  assert.equal(again.headers.get('access-control-allow-origin'), '*');
  const other = await send('GET', '/api/news?source=dbg-press&lang=en&limit=3', { 'if-none-match': etag });
  assert.equal(other.status, 200, 'another limit is another body');
  assert.notEqual(other.headers.get('etag'), etag);
  const head = await send('HEAD', '/api/news?source=dbg-press&lang=en&limit=5');
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('etag'), etag, 'HEAD names the same ETag');
  assert.equal(await head.text(), '');
  const head304 = await send('HEAD', '/api/news?source=dbg-press&lang=en&limit=5', { 'if-none-match': etag });
  assert.equal(head304.status, 304);
});

test('ETag on the JSON, Atom and GraphQL GET answers; none on errors and POST; the preflight allows If-None-Match', async () => {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.startsWith('https://admin.hlx.page/log/')) return Response.json({ entries: [] });
    if (url.includes('query-index.json')) return Response.json({ data: [{ path: '/dbg-de/x', title: 'X', lastModified: 1 }] });
    return new Response('', { status: 404 });
  };
  const env = { ORIGINS, LOG_KEY_COM: 'k', LOG_KEY_EUREX: 'k' };
  const send = (path, init = {}) => worker.fetch(new Request(`${HOST}${path}`, init), env, { waitUntil: () => {} });
  const atom = await send('/api/changes.atom');
  assert.match(atom.headers.get('content-type'), /atom/);
  const atomTag = atom.headers.get('etag');
  assert.match(atomTag, /^W\/"/);
  assert.equal((await send('/api/changes.atom', { headers: { 'if-none-match': atomTag } })).status, 304);
  const index = await send('/api/search-index.json');
  const tag = index.headers.get('etag');
  assert.ok(tag);
  assert.equal((await send('/api/search-index.json', { headers: { 'if-none-match': tag } })).status, 304, 'asOf and tookMs differ per request, the data does not');
  const get = await send(`/api/graphql?query=${encodeURIComponent('{ pages(limit: 1) { total } }')}`);
  assert.ok(get.headers.get('etag'), 'a GraphQL GET is cacheable, so it has an ETag');
  const post = await send('/api/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ pages(limit: 1) { total } }' }) });
  assert.equal(post.headers.get('etag'), null);
  assert.match(post.headers.get('access-control-expose-headers'), /x-rate-limit/i, 'the cost is readable cross-origin');
  const missing = await send('/api/content/dbg-de/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('etag'), null);
  const preflight = await send('/api/news', { method: 'OPTIONS', headers: { origin: 'https://main--dbg-com--moved-permanently.aem.page', 'access-control-request-headers': 'if-none-match' } });
  assert.match(preflight.headers.get('access-control-allow-headers'), /if-none-match/i);
});

test('OpenAPI: the GET operations describe 304 and the description says how', () => {
  const gets = Object.entries(OPENAPI.paths).filter(([, ops]) => ops.get).map(([p, ops]) => [p, ops.get]);
  const json = gets.filter(([p]) => !['/api/graphql/schema'].includes(p));
  assert.ok(json.length >= 14);
  json.forEach(([p, op]) => assert.ok(op.responses['304'], `${p} describes 304`));
  assert.match(OPENAPI.info.description, /ETag/);
  assert.match(OPENAPI.info.description, /If-None-Match/);
});
