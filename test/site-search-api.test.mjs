/* order 128: the site search block asks /api/search for a query of 2 letters or more; browsing stays local */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  apiQuery, entryFromHit, prepare, languageView, twinMap, search,
} from '../blocks/site-search/search.js';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { QUERIES } from './fixtures/search-queries.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url), 'utf8'));
const INDEX = fixture('search-index-live.json');
const MAP = fixture('language-map-live.json');

test('apiQuery: the /api/search address for a state, or null when the query is for the index (empty, one letter, too long)', () => {
  const s = (o) => ({
    q: '', brands: [], types: [], date: '', sort: 'relevance', ...o,
  });
  assert.equal(apiQuery(s({ q: 'Dax ' }), 'de', 0, 20), '/api/search?q=Dax&lang=de&limit=20&offset=0');
  assert.equal(apiQuery(s({ q: 'eurex repo', brands: ['eurex'], types: ['page', 'circular'], date: '30d', sort: 'date' }), 'en', 20, 20),
    '/api/search?q=eurex+repo&lang=en&limit=20&offset=20&brand=eurex&type=page&type=circular&date=30d&sort=date');
  assert.equal(apiQuery(s({ q: 'dax', brands: ['dbg', 'eurex'] }), 'de', 0, 20), '/api/search?q=dax&lang=de&limit=20&offset=0', 'both brands: no brand filter');
  [s({ q: '' }), s({ q: ' a ' }), s({ q: '!!' }), s({ q: 'x'.repeat(101) }), s({ q: 'a b c d e f g h i' }), s({ q: 'da​x' })]
    .forEach((st) => assert.equal(apiQuery(st, 'de', 0, 20), null, JSON.stringify(st.q)));
});

test('entryFromHit: an API hit as the entry the block renders (the same fields as a local entry)', () => {
  const e = entryFromHit({
    path: '/ex-en/markets/idx/dax', url: 'https://eurex.goeslive.today/ex-en/markets/idx/dax', title: 'DAX', description: 'd', brand: 'eurex', lang: 'en', image: null, type: 'page', date: '2026-11-30T21:00:00.000Z', other: false,
  });
  assert.deepEqual(e, {
    item: {
      path: '/ex-en/markets/idx/dax', url: 'https://eurex.goeslive.today/ex-en/markets/idx/dax', title: 'DAX', description: 'd', brand: 'eurex', lang: 'en', type: 'page',
    },
    brand: 'eurex',
    type: 'page',
    date: Date.parse('2026-11-30T21:00:00.000Z') / 1000,
    other: false,
    snippet: null,
  });
  assert.equal(entryFromHit({ path: '/x', brand: 'dbg', type: 'page', date: null }).date, 0);
  // order 154: a body hit's snippet text
  assert.equal(entryFromHit({ path: '/x', snippet: { text: '…die Dividende…', marks: [[5, 13]] } }).snippet, '…die Dividende…');
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('the Eurex search page (brand eurex, English): the API answers the 20 queries as the block did locally', async () => {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    const brand = url.includes('dbg-eurex') ? 'eurex' : 'dbg';
    if (url.includes('/query-index.json')) return Response.json({ data: INDEX.items.filter((i) => i.brand === brand).map(({ brand: b, url: u, ...row }) => row) });
    if (url.endsWith('/language-map.json')) return Response.json(MAP);
    return new Response('', { status: 404 });
  };
  const local = languageView(prepare(INDEX.items), 'en', twinMap(MAP.data));
  for (const q of QUERIES) {
    /* eslint-disable no-await-in-loop */
    const state = {
      q, brands: ['eurex'], types: [], date: '', sort: 'relevance',
    };
    const path = apiQuery(state, 'en', 0, 50);
    const body = await (await worker.fetch(new Request(`https://eurex.goeslive.today${path}`), { ORIGINS }, { waitUntil: () => {} })).json();
    const want = search(local, state);
    assert.equal(body.total, want.total, q);
    assert.deepEqual(body.items.map((i) => entryFromHit(i).item.path), want.items.slice(0, 50).map((x) => x.entry.item.path), q);
    assert.deepEqual(body.facets, want.facets, `${q}: the facet counts too`);
    /* eslint-enable no-await-in-loop */
  }
});
