import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchKey, cachedSearch } from '../tools/workers/dbg-edge/src/api/search-cache.js';

const key = (query) => searchKey(new URL(`https://deutsche-boerse.goeslive.today/api/instruments/search${query}`));

test('searchKey: the same search typed differently is one key', () => {
  assert.equal(key('?q=Siemens'), key('?q=%20siemens%20'));
  assert.equal(key('?q=turbo%20DAX'), key('?q=turbo+dax&sort=relevance&limit=20&offset=0'), 'defaults spelled out or not');
  assert.equal(key('?q=dax&type=Knock-out&type=Optionsschein'), key('?type=Optionsschein&q=dax&type=Knock-out'), 'filter order');
  assert.equal(key('?q=turbo%20d'), key('?q=turbo'), 'a letter after a word is not searched (ftsQuery)');
  assert.equal(key(''), key('?q='), 'no words');
});

test('searchKey: what changes the answer changes the key', () => {
  const base = key('?q=dax');
  ['?q=dax&offset=20', '?q=dax&limit=50', '?q=dax&sort=name', '?q=dax&venue=Xetra', '?q=dax&scope=eurex',
    '?q=dax&maturityFrom=2027-01-01', '?q=dax%20long', '?q=daxx'].forEach((q) => assert.notEqual(key(q), base, q));
});

test('searchKey: ISIN and WKN searches are not cached (cheap, and what an import checks right after)', () => {
  assert.equal(key('?q=DE0007164600'), null);
  assert.equal(key('?q=de0007164600'), null);
  assert.equal(key('?q=716460'), null);
  assert.equal(key('?q=A0RPWH'), null);
  assert.notEqual(key('?q=siemens'), null);
});

const SEARCH = (q) => new URL(`https://deutsche-boerse.goeslive.today/api/instruments/search?q=${q}`);
const found = async () => Response.json({ total: 2, meta: {} });

test('cachedSearch: a shared search is kept alive when its visitor leaves (ctx.waitUntil from the start)', async () => {
  const kept = [];
  let finish;
  const compute = () => new Promise((r) => { finish = () => r(found()); });
  const env = { SEARCH_CACHE: { match: async () => undefined, put: async () => {} } };
  const answer = cachedSearch(SEARCH('siemens'), env, compute, Date.now(), { waitUntil: (p) => kept.push(p) });
  assert.equal(kept.length, 1, 'before the search has answered');
  await new Promise((r) => { setTimeout(r, 10); });
  finish();
  assert.equal((await answer).status, 200);
  await Promise.all(kept);
});

test('cachedSearch: when the running search is lost, an identical one waiting for it searches itself', async () => {
  let lost = true;
  const match = async () => ({ text: async () => { throw new Error('This promise was created by a request that has since ended'); } });
  const env = { SEARCH_CACHE: { match: (id) => (lost && id.endsWith('/version') ? match() : Promise.resolve(undefined)), put: async () => {} } };
  const first = cachedSearch(SEARCH('bayer'), env, found);
  const second = cachedSearch(SEARCH('bayer'), env, found);
  lost = false;
  await assert.rejects(first);
  assert.equal((await second).status, 200);
  assert.equal((await cachedSearch(SEARCH('bayer'), env, found)).status, 200, 'and the next one too');
});

test('cachedSearch: a failed search fails for everyone who shares it, D1 is asked once', async () => {
  let asked = 0;
  const compute = async () => { asked += 1; throw new Error('D1 DB is overloaded'); };
  const env = { SEARCH_CACHE: { match: async () => undefined, put: async () => {} } };
  const both = await Promise.allSettled([1, 2].map(() => cachedSearch(SEARCH('basf'), env, compute)));
  assert.deepEqual(both.map((r) => r.reason?.message), ['D1 DB is overloaded', 'D1 DB is overloaded']);
  assert.equal(asked, 1);
});
