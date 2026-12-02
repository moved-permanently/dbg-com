// The polite API client of the digest: ETag cache, one request at a time, timeout, one retry,
// at most 10 requests a run. Against recorded answers only (test/fixtures), never the live API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient, USER_AGENT, MAX_REQUESTS } from '../lib/client.mjs';

const BASE = 'https://deutsche-boerse.goeslive.today';
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const RECORDED = ['press-en', 'ir-voting-rights-en', 'instruments-sap'].map(fixture);

/** a fake API from the recorded answers: 304 when If-None-Match names the recorded ETag */
function recordedApi() {
  const calls = [];
  let inFlight = 0;
  let most = 0;
  const fetchFn = async (url, init = {}) => {
    inFlight += 1;
    most = Math.max(most, inFlight);
    await new Promise((r) => { setTimeout(r, 3); });
    inFlight -= 1;
    const u = new URL(url);
    const headers = init.headers || {};
    calls.push({ path: `${u.pathname}${u.search}`, headers });
    const rec = RECORDED.find((r) => r.path === `${u.pathname}${u.search}`);
    if (!rec) return new Response('{"error":"not-found"}', { status: 404 });
    if (headers['if-none-match'] === rec.etag) return new Response(null, { status: 304, headers: { etag: rec.etag } });
    return new Response(JSON.stringify(rec.body), { status: 200, headers: { etag: rec.etag, 'content-type': 'application/json' } });
  };
  return { fetchFn, calls, most: () => most };
}

test('first run: 200s, ETags kept in the cache; second run with that cache: 304s and the same bodies', async () => {
  const api = recordedApi();
  const first = createClient({ base: BASE, fetchFn: api.fetchFn });
  const a = [];
  for (const r of RECORDED) a.push(await first.get(r.path)); // eslint-disable-line no-await-in-loop
  assert.deepEqual(a.map((x) => x.status), [200, 200, 200]);
  assert.deepEqual(Object.values(first.cache).map((e) => e.etag), RECORDED.map((r) => r.etag));
  assert.ok(api.calls.every((c) => !c.headers['if-none-match']), 'nothing to revalidate yet');

  const second = createClient({ base: BASE, fetchFn: api.fetchFn, cache: JSON.parse(JSON.stringify(first.cache)) });
  const b = [];
  for (const r of RECORDED) b.push(await second.get(r.path)); // eslint-disable-line no-await-in-loop
  assert.deepEqual(b.map((x) => [x.status, x.fromCache]), [[304, true], [304, true], [304, true]]);
  assert.deepEqual(b.map((x) => x.body), a.map((x) => x.body));
  assert.deepEqual(api.calls.slice(3).map((c) => c.headers['if-none-match']), RECORDED.map((r) => r.etag));
  assert.deepEqual(second.log.map((l) => l.status), [304, 304, 304]);
});

test('every request names the example and asks for JSON', async () => {
  const api = recordedApi();
  await createClient({ base: BASE, fetchFn: api.fetchFn }).get(RECORDED[0].path);
  assert.match(USER_AGENT, /^dbg-node-digest\/\d+\.\d+ \(\+https:\/\/github\.com\/moved-permanently\/dbg-com\/tree\/main\/examples\/node-digest\)$/);
  assert.equal(api.calls[0].headers['user-agent'], USER_AGENT);
  assert.equal(api.calls[0].headers.accept, 'application/json');
});

test('one request at a time, even when asked for several at once', async () => {
  const api = recordedApi();
  const client = createClient({ base: BASE, fetchFn: api.fetchFn });
  const answers = await Promise.all(RECORDED.map((r) => client.get(r.path)));
  assert.deepEqual(answers.map((x) => x.status), [200, 200, 200]);
  assert.equal(api.most(), 1);
});

test('a timeout or a 5xx is tried once more; a 4xx (also 429) is not', async () => {
  let n = 0;
  const flaky = createClient({
    base: BASE, retryDelayMs: 1, fetchFn: async () => { n += 1; return n === 1 ? new Response('', { status: 503 }) : Response.json({ items: [] }); },
  });
  const ok = await flaky.get('/api/news?source=dbg-press');
  assert.deepEqual([ok.status, ok.attempts, n], [200, 2, 2]);

  let slow = 0;
  const hanging = createClient({
    base: BASE,
    timeoutMs: 20,
    retryDelayMs: 1,
    fetchFn: (url, init) => { slow += 1; return new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => reject(init.signal.reason)); }); },
  });
  const started = Date.now();
  await assert.rejects(hanging.get('/api/news'), /GET \/api\/news: no answer in 20 ms \(tried twice\)/);
  assert.equal(slow, 2);
  assert.ok(Date.now() - started < 1000);

  let calls = 0;
  const limited = createClient({
    base: BASE, retryDelayMs: 1, fetchFn: async () => { calls += 1; return new Response('{"error":"rate-limited"}', { status: 429, headers: { 'retry-after': '60' } }); },
  });
  await assert.rejects(limited.get('/api/news'), /GET \/api\/news: HTTP 429, rate limited: try again in 60 s/);
  assert.equal(calls, 1);
  await assert.rejects(createClient({ base: BASE, fetchFn: async () => new Response('', { status: 404 }) }).get('/api/x'), /HTTP 404/);
});

test('never more than 10 requests a run (retries count); nothing outside the API base', async () => {
  assert.equal(MAX_REQUESTS, 10);
  let calls = 0;
  const client = createClient({ base: BASE, fetchFn: async () => { calls += 1; return Response.json({}); } });
  for (let i = 0; i < 10; i += 1) await client.get(`/api/news?i=${i}`); // eslint-disable-line no-await-in-loop
  await assert.rejects(client.get('/api/news?i=10'), /request budget of 10 used/);
  assert.equal(calls, 10);
  assert.equal(client.requests(), 10);
  await assert.rejects(createClient({ base: BASE, fetchFn: async () => Response.json({}) }).get('https://example.com/api/news'), /only paths of https:\/\/deutsche-boerse\.goeslive\.today/);
});

test('a 304 without a cached body is an error, not an empty answer; an answer that is not JSON too', async () => {
  const c = createClient({ base: BASE, cache: { [`${BASE}/api/x`]: { etag: 'W/"a"' } }, fetchFn: async () => new Response(null, { status: 304 }) });
  await assert.rejects(c.get('/api/x'), /304 without a cached answer/);
  await assert.rejects(createClient({ base: BASE, fetchFn: async () => new Response('<html>') }).get('/api/x'), /not JSON/);
});
