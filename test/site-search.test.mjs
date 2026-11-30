import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fold, terms, prepare, search, highlight, readState, writeState, resultUrl,
} from '../blocks/site-search/search.js';

const index = JSON.parse(readFileSync(new URL('./fixtures/site-search-index.json', import.meta.url), 'utf8'));
const entries = prepare(index.items);
const NOW = 1796060000 * 1000; // 2026-11-30
const run = (state) => search(entries, state, NOW);
const paths = (result) => result.items.map((r) => r.entry.item.path);

test('fold lowercases and drops accents; ß becomes ss', () => {
  assert.equal(fold('Frankfurter Wertpapierbörse'), 'frankfurter wertpapierborse');
  assert.equal(fold('Straße ÄÖÜ é'), 'strasse aou e');
});

test('terms: words of the query, with ae/oe/ue spelled out as umlauts too', () => {
  assert.deepEqual(terms('  Börse  AG '), [['borse'], ['ag']]);
  assert.deepEqual(terms('Boerse'), [['boerse', 'borse']]);
  assert.deepEqual(terms(''), []);
});

test('a title hit ranks above a description hit; every word must match', () => {
  const r = run({ q: 'eurex' });
  assert.equal(r.items[0].entry.item.title, 'October 2026 Figures at Eurex');
  assert.ok(paths(r).includes('/ex-en/markets'), 'description match is found too');
  assert.deepEqual(paths(run({ q: 'eurex japanese' })), ['/ex-en/find/news-center/news/eurex-expands-into-japanese-equity-derivatives-4321987']);
  assert.equal(run({ q: 'eurex zzzz' }).total, 0);
});

test('words match by prefix, and inside German compounds from three letters', () => {
  assert.ok(paths(run({ q: 'invest' })).includes('/dbg-de/investor-relations'));
  const boerse = paths(run({ q: 'börse' }));
  assert.ok(boerse.includes('/dbg-de/maerkte-services/handel/frankfurter-wertpapierboerse'), 'Wertpapierbörse');
  assert.ok(boerse.includes('/dbg-de/ueber-uns/kontakt/boersenlexikon'), 'Börsenlexikon');
  assert.deepEqual(paths(run({ q: 'boerse' })).sort(), boerse.sort(), 'oe finds ö');
  assert.equal(run({ q: 'ag' }).items.every((r) => /\bag\b/i.test(`${r.entry.item.title} ${r.entry.item.description}`)), true, 'two letters: no infix');
});

test('brand and type filters; facet counts ignore their own filter', () => {
  const r = run({ q: 'eurex', brands: ['eurex'] });
  assert.ok(r.items.every((x) => x.entry.item.brand === 'eurex'));
  assert.deepEqual(r.facets.brand, { dbg: 1, eurex: 3 });
  assert.equal(r.total, 3);
  const t = run({ q: '', types: ['news', 'circular'] });
  assert.deepEqual(paths(t).sort(), [
    '/dbg-de/media/news-stories/explainers/digitale-emission-3719936',
    '/ex-en/find/circulars/circular-5789404',
    '/ex-en/find/news-center/news/eurex-expands-into-japanese-equity-derivatives-4321987',
  ]);
  assert.equal(t.facets.type.page, 7, 'items without a type count as page');
  assert.equal(t.facets.brand.dbg, 1);
});

test('date filter by last modification; no date means not in a date range', () => {
  assert.deepEqual(paths(run({ date: '7d', sort: 'date' })), [
    '/dbg-de',
    '/dbg-de/media/news-stories/media-releases/october-2026-figures-at-eurex-5692330',
    '/dbg-de/media/news-stories/explainers/digitale-emission-3719936',
    '/ex-en/find/circulars/circular-5789404',
    '/ex-en/markets',
    '/dbg-de/investor-relations',
  ]);
  assert.equal(run({ date: '30d' }).total, 7);
  assert.equal(run({ date: '1y' }).total, 10);
  assert.equal(run({}).total, 11);
});

test('without a query results are newest first; sort=date also orders a query by date', () => {
  assert.equal(paths(run({}))[0], '/dbg-de');
  assert.equal(paths(run({})).at(-1), '/dbg-de/meta/impressum');
  const byDate = run({ q: 'eurex', sort: 'date' }).items.map((r) => r.entry.date);
  assert.deepEqual(byDate, [...byDate].sort((a, b) => b - a));
});

test('highlight marks the matched parts, umlauts included, in the original text', () => {
  assert.deepEqual(highlight('Frankfurter Wertpapierbörse', terms('boerse')), [
    { text: 'Frankfurter Wertpapier', mark: false },
    { text: 'börse', mark: true },
  ]);
  assert.deepEqual(highlight('Ab und an', terms('a')), [
    { text: 'A', mark: true }, { text: 'b und ', mark: false }, { text: 'a', mark: true }, { text: 'n', mark: false },
  ]);
  assert.deepEqual(highlight('', terms('x')), []);
  assert.deepEqual(highlight('Straße', terms('strasse')), [{ text: 'Straße', mark: true }]);
});

test('the query and filters live in the URL and survive a round trip', () => {
  const state = {
    q: 'dax futures', brands: ['eurex'], types: ['news', 'press release'], date: '30d', sort: 'date',
  };
  const qs = writeState(state);
  assert.equal(qs, '?q=dax+futures&brand=eurex&type=news&type=press+release&date=30d&sort=date');
  assert.deepEqual(readState(qs), state);
  assert.equal(writeState({ q: '', brands: [], types: [] }), '');
  assert.deepEqual(readState('?brand=nope&date=5y&sort=x&type=page'), {
    q: '', brands: [], types: ['page'], date: '', sort: 'relevance',
  });
});

test('results link to the page on its own brand host', () => {
  assert.equal(resultUrl(index.items[7]), 'https://eurex.goeslive.today/ex-en/markets');
  assert.equal(resultUrl(index.items[5]), 'https://deutsche-boerse.goeslive.today/dbg-de/ueber-uns/kontakt/boersenlexikon');
  assert.equal(resultUrl({ brand: 'eurex', path: '/ex-en/x', url: ['javascript', 'alert(1)'].join(':') }), 'https://eurex.goeslive.today/ex-en/x');
});

test('a few thousand entries: prepare and search stay fast', () => {
  const words = ['derivate', 'clearing', 'börse', 'index', 'dax', 'futures', 'anleihe', 'kennzahlen', 'eurex', 'handel', 'nachhaltigkeit', 'report'];
  const big = Array.from({ length: 5000 }, (_, i) => ({
    brand: i % 2 ? 'eurex' : 'dbg',
    path: `/x/${i}`,
    title: `${words[i % 12]} ${words[(i * 7) % 12]} ${i}`,
    description: Array.from({ length: 25 }, (__, j) => words[(i + j * 5) % 12]).join(' '),
    lastModified: 1790000000 + i * 100,
    type: ['page', 'news', 'press release', 'circular'][i % 4],
  }));
  let t = performance.now();
  const prepared = prepare(big);
  const prepMs = performance.now() - t;
  t = performance.now();
  ['d', 'da', 'dax', 'dax fut', 'boerse clearing', 'zzz'].forEach((q) => search(prepared, { q, brands: ['eurex'], types: ['news'] }, NOW));
  const searchMs = (performance.now() - t) / 6;
  assert.ok(prepMs < 200, `prepare ${prepMs.toFixed(1)} ms`);
  assert.ok(searchMs < 30, `search ${searchMs.toFixed(1)} ms`);
});

test('readState: a block default brand applies only when the address names none', () => {
  assert.deepEqual(readState('?q=dax', { brands: ['eurex'] }).brands, ['eurex']);
  assert.deepEqual(readState('?q=dax&brand=dbg', { brands: ['eurex'] }).brands, ['dbg']);
  assert.deepEqual(readState('?q=dax', { brands: ['nope'] }).brands, []);
  assert.deepEqual(readState('?q=dax').brands, []);
  assert.equal(readState('?q=dax', { brands: ['eurex'] }).q, 'dax');
});
