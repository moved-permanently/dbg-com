/* order 91: one news cache entry per source, language and tag, whatever the limit */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { newsCacheKey, cutNews } from '../tools/workers/dbg-edge/src/api/news-cache.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const u = (q) => new URL(`https://eurex.goeslive.today/api/news${q}`);

test('newsCacheKey: the limit is not part of the key (one entry serves every limit), except a press list beyond its first page (order 114)', () => {
  assert.equal(newsCacheKey(u('?source=eurex-circulars&limit=3&lang=en')), newsCacheKey(u('?source=eurex-circulars&limit=10&lang=en')));
  assert.equal(newsCacheKey(u('?source=eurex-circulars&lang=en')), newsCacheKey(u('?source=eurex-circulars&limit=7&lang=en')));
  assert.equal(newsCacheKey(u('?source=eurex-circulars&limit=50&lang=en')), newsCacheKey(u('?source=eurex-circulars&limit=300&lang=en')), 'one entry for every limit beyond the first page');
  assert.notEqual(newsCacheKey(u('?source=eurex-circulars&limit=10')), newsCacheKey(u('?source=eurex-circulars&limit=11')));
  assert.equal(newsCacheKey(u('?source=all&limit=3')), newsCacheKey(u('?source=all&limit=50')));
  assert.notEqual(newsCacheKey(u('?source=eurex-circulars&tag=focus')), newsCacheKey(u('?source=eurex-circulars')));
  assert.notEqual(newsCacheKey(u('?source=dbg-press&lang=de')), newsCacheKey(u('?source=dbg-press&lang=en')));
});

test('cutNews: the stored answer cut to the asked limit (1 to 50, default 10), everything else kept', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ title: `t${i}` }));
  const text = JSON.stringify({ items, meta: { source: 's', asOf: 'a' } });
  const three = JSON.parse(cutNews(text, u('?limit=3')));
  assert.deepEqual(three.items.map((i) => i.title), ['t0', 't1', 't2']);
  assert.deepEqual(three.meta, { source: 's', asOf: 'a' });
  assert.equal(JSON.parse(cutNews(text, u(''))).items.length, 10, 'the default limit');
  assert.equal(JSON.parse(cutNews(text, u('?limit=0'))).items.length, 10, '0 is the default, as the route reads it');
  assert.equal(JSON.parse(cutNews(text, u('?limit=-4'))).items.length, 1, 'at least one');
  assert.equal(JSON.parse(cutNews(text, u('?limit=99'))).items.length, 12, 'at most 50, here all 12');
  assert.equal(cutNews('not json', u('?limit=3')), 'not json');
  assert.equal(cutNews('{"error":"x"}', u('?limit=3')), '{"error":"x"}', 'no items: unchanged');
});

function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
}

test('GET /api/news: a list asked with another limit is answered from the same entry, no upstream call', async () => {
  let upstream = 0;
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('eurex.com')) {
      upstream += 1;
      return new Response(fixture('eurex-circulars.html'));
    }
    return new Response('x', { status: 404 });
  };
  const now = Date.parse('2026-12-01T08:00:00Z');
  const env = {
    ORIGINS: 'eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live', NEWS_CACHE: fakeCache(), NEWS_CLOCK: () => now,
  };
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };
  const get = async (q) => {
    const res = await worker.fetch(new Request(`https://eurex.goeslive.today/api/news?source=eurex-circulars&lang=en${q}`), env, ctx);
    await Promise.all(waits);
    return { res, body: await res.json() };
  };
  // the fixture has 10 circulars: asked first with 3, the entry still holds all 10
  const three = await get('&limit=3');
  assert.equal(three.res.headers.get('x-news-cache'), 'miss');
  assert.equal(three.body.items.length, 3);
  const ten = await get('&limit=10');
  assert.equal(ten.res.headers.get('x-news-cache'), 'fresh', 'the entry holds the long list, not the first limit asked');
  assert.equal(ten.body.items.length, 10);
  assert.deepEqual(three.body.items, ten.body.items.slice(0, 3));
  const five = await get('&limit=5');
  assert.equal(five.res.headers.get('x-news-cache'), 'fresh', 'another limit, the same entry');
  assert.equal(five.body.items.length, 5);
  assert.equal(upstream, 1, 'one upstream read for all three limits');
});
