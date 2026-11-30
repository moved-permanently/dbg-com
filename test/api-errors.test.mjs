import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fetchApi } from '../scripts/api.js';

let calls = [];
const answers = new Map();
const saved = {};

before(() => {
  saved.window = globalThis.window;
  saved.fetch = globalThis.fetch;
  globalThis.window = { location: { hostname: 'localhost' } };
  globalThis.fetch = async (url) => {
    calls.push(url);
    const { status, body } = answers.get(new URL(url).pathname + new URL(url).search);
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, statusText: 'x' });
  };
});

after(() => {
  globalThis.window = saved.window;
  globalThis.fetch = saved.fetch;
});

test('a 400 answer throws with the API message, status and error code', async () => {
  answers.set('/api/instruments/search?q=dax&sort=maturity', {
    status: 400,
    body: { error: 'too-broad', message: 'sorting needs at most 250000 hits, found 478272: filter or add words' },
  });
  await assert.rejects(fetchApi('/api/instruments/search?q=dax&sort=maturity'), (error) => {
    assert.equal(error.message, 'sorting needs at most 250000 hits, found 478272: filter or add words');
    assert.equal(error.status, 400);
    assert.equal(error.code, 'too-broad');
    return true;
  });
  assert.equal(calls.at(-1), 'https://deutsche-boerse.goeslive.today/api/instruments/search?q=dax&sort=maturity');
});

test('a non-JSON error still has the status and no code', async () => {
  answers.set('/api/x', { status: 502, body: '<html>bad gateway</html>' });
  await assert.rejects(fetchApi('/api/x'), (error) => {
    assert.equal(error.status, 502);
    assert.equal(error.code, undefined);
    assert.match(error.message, /^502/);
    return true;
  });
});

test('a 200 answer is the parsed body', async () => {
  answers.set('/api/ok', { status: 200, body: { total: 1, meta: { mock: false } } });
  assert.deepEqual(await fetchApi('/api/ok'), { total: 1, meta: { mock: false } });
});
