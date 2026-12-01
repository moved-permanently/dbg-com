/* order 113: /api/changes keeps each admin-log read 60 s, like /api/changes.atom */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

/**
 * A Cache API stand-in that behaves like the Workers runtime: a write takes a moment, and once the
 * answer is sent and the promises handed to ctx.waitUntil have settled, the invocation ends and a
 * write still under way is lost (a promise neither awaited nor passed to waitUntil is cancelled).
 */
function runtime() {
  const store = new Map();
  let invocation = 0;
  const cache = {
    match: async (id) => (store.has(String(id)) ? new Response(store.get(String(id))) : undefined),
    put(id, resp) {
      const mine = invocation;
      return resp.text().then((text) => new Promise((resolve) => {
        setTimeout(() => {
          if (mine === invocation) store.set(String(id), text);
          resolve();
        }, 5);
      }));
    },
  };
  const run = async (request, env) => {
    const kept = [];
    const res = await worker.fetch(request, { ...env, CHANGES_CACHE: cache }, { waitUntil: (p) => kept.push(p) });
    const body = await res.text();
    await Promise.allSettled(kept);
    invocation += 1; // the invocation ends: what is not stored yet is lost
    return { res, body };
  };
  return { run, store };
}

function withLog() {
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.startsWith('https://admin.hlx.page/log/')) {
      calls.push(url);
      return Response.json({ entries: [] });
    }
    return new Response('', { status: 404 });
  };
  return calls;
}

const env = { ORIGINS, LOG_KEY_COM: 'key-com', LOG_KEY_EUREX: 'key-eurex' };

// the clock of the tests: one moment unless a test moves it
const realNow = Date.now;
let clock = Date.parse('2026-12-01T22:07:30Z');
Date.now = () => clock;
process.on('exit', () => { Date.now = realNow; });
const at = (path) => new Request(`https://deutsche-boerse.goeslive.today${path}`);

test('GET /api/changes: the log reads are stored, so the next request within the minute reads no log', async () => {
  const calls = withLog();
  const { run, store } = runtime();
  const first = await run(at('/api/changes'), env);
  assert.equal(first.res.status, 200);
  assert.equal(calls.length, 2, 'the first request reads both logs');
  assert.equal(store.size, 2, 'both reads are kept (the cache write outlives the answer)');
  const second = await run(at('/api/changes'), env);
  assert.equal(second.res.status, 200);
  assert.equal(calls.length, 2, 'the second request reads no log');
  assert.deepEqual(JSON.parse(second.body).items, JSON.parse(first.body).items);
});

test('GET /api/changes and /api/changes.atom share the stored reads, both ways', async () => {
  const calls = withLog();
  const { run } = runtime();
  await run(at('/api/changes.atom'), env);
  await run(at('/api/changes?brand=dbg'), env);
  await run(at('/api/changes'), env);
  await run(at('/api/changes.atom?lang=de'), env);
  assert.equal(calls.length, 2, 'one read per site for all four (the same minute)');
});

test('a read is kept 60 s from when it was read, also across a minute (the window is not the key)', async () => {
  const calls = withLog();
  const { run } = runtime();
  clock = Date.parse('2026-12-01T22:07:50Z');
  await run(at('/api/changes'), env);
  assert.equal(calls.length, 2);
  clock = Date.parse('2026-12-01T22:08:20Z');
  await run(at('/api/changes'), env);
  await run(at('/api/changes.atom'), env);
  assert.equal(calls.length, 2, '30 s later, in the next minute: still the first read');
  clock = Date.parse('2026-12-01T22:08:51Z');
  const late = await run(at('/api/changes'), env);
  assert.equal(calls.length, 4, '61 s after the read: read again');
  assert.match(calls[3], /to=2026-12-01T22%3A09%3A00\.000Z/, 'the new read reaches the present');
  assert.match(calls[3], /from=2026-11-30T22%3A00%3A00\.000Z/, 'from the hour the window starts in');
  assert.equal(JSON.parse(late.body).since, '2026-11-30T22:08:51.000Z', 'the answer keeps its own since');
  clock = Date.parse('2026-12-01T22:09:00Z');
  await run(at('/api/changes?since=2026-11-29T12:00:00Z'), env);
  assert.equal(calls.length, 6, 'a window starting earlier than the kept read: its own read');
  clock = Date.parse('2026-12-01T22:07:30Z');
});
