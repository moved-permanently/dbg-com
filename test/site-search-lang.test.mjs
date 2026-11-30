import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  prepare, search, entryLang, twinMap, languageView,
} from '../blocks/site-search/search.js';

const ITEMS = [
  {
    brand: 'dbg', path: '/dbg-de/media', title: 'Media', description: 'Medienmitteilungen', lang: 'de', lastModified: 100,
  },
  {
    brand: 'dbg', path: '/dbg-en/media', title: 'Media', description: 'Press releases', lang: 'en', lastModified: 101,
  },
  {
    brand: 'dbg', path: '/dbg-de/investor-relations/kontakt', title: 'Kontakt Investor Relations', lang: 'de', lastModified: 90,
  },
  {
    brand: 'dbg', path: '/dbg-en/about-us/deutsche-boerse-group/25db1', title: '25 Years of IPO', lang: 'en', lastModified: 80,
  },
  {
    brand: 'dbg', path: '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo', title: '25 Jahre IPO', lang: 'de', lastModified: 79,
  },
  {
    brand: 'eurex', path: '/ex-en/markets', title: 'Markets', description: 'Media and markets at Eurex', lang: 'en', lastModified: 70,
  },
  {
    brand: 'dbg', path: '/dbg-en/only-english', title: 'Media kit', lastModified: 60,
  },
];
const ROWS = [
  { de: '/dbg-de/media', en: '/dbg-en/media' },
  { de: '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo', en: '/dbg-en/about-us/deutsche-boerse-group/25db1' },
];

test('entryLang: the index lang, else the language folder, else English for Eurex', () => {
  assert.equal(entryLang(ITEMS[0]), 'de');
  assert.equal(entryLang({ path: '/dbg-en/x' }), 'en');
  assert.equal(entryLang({ path: '/ex-en/x', lang: '' }), 'en');
  assert.equal(entryLang({ brand: 'eurex', path: '/foo' }), 'en');
  assert.equal(entryLang({ brand: 'dbg', path: '/migration-status/x' }), '');
  assert.equal(entryLang({ path: '/dbg-de/x', lang: 'EN-gb' }), 'en');
});

test('twinMap: both directions from the language map rows', () => {
  const twins = twinMap(ROWS);
  assert.equal(twins.get('/dbg-de/media'), '/dbg-en/media');
  assert.equal(twins.get('/dbg-en/media'), '/dbg-de/media');
  assert.equal(twins.get('/dbg-en/about-us/deutsche-boerse-group/25db1'), '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo');
  assert.equal(twinMap(undefined).size, 0);
  assert.equal(twinMap([{ de: '/dbg-de/x' }, null]).size, 0);
});

const paths = (entries) => entries.map((e) => e.item.path);

test('languageView on a German page: German pages, no English twins, other English pages marked', () => {
  const view = languageView(prepare(ITEMS), 'de', twinMap(ROWS));
  assert.deepEqual(paths(view), [
    '/dbg-de/media', '/dbg-de/investor-relations/kontakt', '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo',
    '/ex-en/markets', '/dbg-en/only-english',
  ]);
  assert.deepEqual(view.filter((e) => e.other).map((e) => e.item.path), ['/dbg-en/only-english']);
  assert.equal(view.find((e) => e.item.brand === 'eurex').other, false, 'Eurex is findable as today, not marked');
});

test('languageView on an English page: English twins replace the German ones, German-only pages stay (marked)', () => {
  const view = languageView(prepare(ITEMS), 'en-GB', twinMap(ROWS));
  assert.deepEqual(paths(view), [
    '/dbg-en/media', '/dbg-de/investor-relations/kontakt', '/dbg-en/about-us/deutsche-boerse-group/25db1',
    '/ex-en/markets', '/dbg-en/only-english',
  ]);
  assert.deepEqual(view.filter((e) => e.other).map((e) => e.item.path), ['/dbg-de/investor-relations/kontakt']);
});

test('languageView without a language map keeps everything, marking the other language', () => {
  const view = languageView(prepare(ITEMS), 'de', twinMap([]));
  assert.equal(view.length, ITEMS.length);
  assert.equal(view.filter((e) => e.other).length, 3);
});

test('search ranks the page language before the other language, at any score', () => {
  const view = languageView(prepare(ITEMS), 'en', twinMap(ROWS));
  const r = search(view, { q: 'kontakt media' }, 0);
  assert.deepEqual(r.items.map((x) => x.entry.item.path), []);
  const m = search(view, { q: 'media' }, 0);
  assert.equal(m.items.at(-1)?.entry.other ?? false, false, 'nothing marked matches media here');
  const k = search(view, { q: 'investor' }, 0);
  assert.deepEqual(k.items.map((x) => x.entry.item.path), ['/dbg-de/investor-relations/kontakt']);
  const all = search(view, {}, 0).items.map((x) => x.entry.item.path);
  assert.equal(all.at(-1), '/dbg-de/investor-relations/kontakt', 'the German-only page comes after the English ones');
});
