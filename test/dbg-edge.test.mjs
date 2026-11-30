import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { originFor } from '../tools/workers/dbg-edge/src/index.js';

const env = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    calls.push({ req, init });
    return respond(req);
  };
  return calls;
}

test('originFor maps each brand host to its aem.live origin', () => {
  assert.equal(originFor('deutsche-boerse.goeslive.today', env), 'main--dbg-com--moved-permanently.aem.live');
  assert.equal(originFor('EUREX.goeslive.today', env), 'main--dbg-eurex--moved-permanently.aem.live');
  assert.equal(originFor('other.goeslive.today', env), null);
});

test('a page goes to its brand origin without query, with the forwarded host', async () => {
  const calls = withFetch(() => new Response('<html></html>', { headers: { 'content-type': 'text/html', 'cache-control': 'max-age=7200, must-revalidate', age: '12' } }));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/de/produkte?utm_source=x'), env);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].req.url, 'https://main--dbg-eurex--moved-permanently.aem.live/de/produkte');
  assert.equal(calls[0].req.headers.get('x-forwarded-host'), 'eurex.goeslive.today');
  assert.equal(calls[0].req.headers.get('x-byo-cdn-type'), 'cloudflare');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'max-age=60, must-revalidate');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(res.headers.get('age'), null);
});

test('json keeps only limit, offset and sheet', async () => {
  const calls = withFetch(() => new Response('{}', { headers: { 'content-type': 'application/json' } }));
  await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/query-index.json?offset=10&x=1&limit=5'), env);
  assert.equal(calls[0].req.url, 'https://main--dbg-com--moved-permanently.aem.live/query-index.json?limit=5&offset=10');
});

test('drafts and unknown hosts answer 404 without an origin call', async () => {
  const calls = withFetch(() => new Response('x'));
  assert.equal((await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/drafts/x'), env)).status, 404);
  assert.equal((await worker.fetch(new Request('https://nope.goeslive.today/'), env)).status, 404);
  assert.equal(calls.length, 0);
});

test('media keeps its own caching headers', async () => {
  withFetch(() => new Response('img', { headers: { 'content-type': 'image/jpeg', 'cache-control': 'max-age=31536000, immutable' } }));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/media_1234567890123456789012345678901234567890ab.jpeg?width=750&format=webply&x=1'), env);
  assert.equal(res.headers.get('cache-control'), 'max-age=31536000, immutable');
});
