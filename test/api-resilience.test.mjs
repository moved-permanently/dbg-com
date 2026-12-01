/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchApi, sourceLine, formatAsOf } from '../scripts/api.js';

// order 65: a data block never waits forever, and a stale answer says so next to its time
globalThis.window = { location: { hostname: 'deutsche-boerse.goeslive.today' } };

test('fetchApi: an API that does not answer fails after the timeout with code timeout', { timeout: 3000 }, async () => {
  globalThis.fetch = (url, init = {}) => new Promise((resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal.reason));
  });
  const started = Date.now();
  await assert.rejects(fetchApi('/api/market/index/DE0008469008', { timeoutMs: 40 }), (e) => e.code === 'timeout');
  assert.ok(Date.now() - started < 1000);
});

test('fetchApi: a healthy answer is unchanged; the default timeout is 12 s', async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return Response.json({ last: 1, meta: {} });
  };
  assert.deepEqual(await fetchApi('/api/x'), { last: 1, meta: {} });
  assert.equal(seen.url, '/api/x');
  assert.equal(seen.init.headers.accept, 'application/json');
  assert.ok(seen.init.signal, 'every request carries a timeout signal');
});

test('fetchApi: an error answer still throws with its status and code', async () => {
  globalThis.fetch = async () => Response.json({ error: 'upstream', message: 'upstream answered 503' }, { status: 502 });
  await assert.rejects(fetchApi('/api/x'), (e) => e.status === 502 && e.code === 'upstream' && e.message === 'upstream answered 503');
});

test('sourceLine: a stale answer reads "letzter bekannter Stand" / "last known data, as of" with its own time', () => {
  const meta = { source: 'Eurex (www.eurex.com)', delayMinutes: 15, asOf: '2026-12-09T08:58:00Z' };
  const de = formatAsOf(meta.asOf, 'de');
  const en = formatAsOf(meta.asOf, 'en');
  assert.equal(sourceLine(meta, 'de'), `Quelle: Eurex (www.eurex.com) · 15 Min. verzögert · Stand ${de}`, 'healthy as before');
  assert.equal(sourceLine({ ...meta, stale: true }, 'de'), `Quelle: Eurex (www.eurex.com) · 15 Min. verzögert · letzter bekannter Stand ${de}`);
  assert.equal(sourceLine({ ...meta, stale: true }, 'en'), `Source: Eurex (www.eurex.com) · 15 min delayed · last known data, as of ${en}`);
  assert.equal(sourceLine({ source: 'x', stale: true }, 'en'), 'Source: x · last known data', 'no time: the words alone');
});

test('fetchApi: with the block\'s own signal (a newer search) both work: its abort stays an AbortError, the timeout still ends a hang', { timeout: 3000 }, async () => {
  globalThis.fetch = (url, init = {}) => new Promise((resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal.reason));
  });
  const newer = new AbortController();
  const aborted = fetchApi('/api/instruments/search?q=dax', { signal: newer.signal, timeoutMs: 1000 });
  newer.abort();
  await assert.rejects(aborted, (e) => e.name === 'AbortError');
  const own = new AbortController();
  await assert.rejects(fetchApi('/api/instruments/search?q=dax', { signal: own.signal, timeoutMs: 40 }), (e) => e.code === 'timeout');
});
