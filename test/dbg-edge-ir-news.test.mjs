/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseNews, rssChannel } from '../tools/workers/dbg-edge/src/api/news.js';
import { newsCacheKey, newsWindows } from '../tools/workers/dbg-edge/src/api/news-cache.js';

// order 59: the EQS-fed IR lists of www.deutsche-boerse.com as live sources, in both languages
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const env = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live',
};
const W = 'https://www.deutsche-boerse.com';
const IR = {
  'dbg-ad-hoc': {
    de: `${W}/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen`,
    en: `${W}/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements`,
    name: { de: 'Ad-hoc-Meldungen der Deutsche Börse', en: 'Deutsche Börse ad-hoc announcements' },
  },
  'dbg-voting-rights': {
    de: `${W}/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen`,
    en: `${W}/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings`,
    name: { de: 'Stimmrechtsmitteilungen der Deutsche Börse', en: 'Deutsche Börse notifications of major holdings' },
  },
  'dbg-regulatory': {
    de: `${W}/dbg-de/investor-relations/mitteilungen-und-services/sonstige-regulatorische-meldungen`,
    en: `${W}/dbg-en/investor-relations/announcements-and-services/other-regulatory-announcements`,
    name: { de: 'Sonstige regulatorische Meldungen der Deutsche Börse', en: 'Deutsche Börse other regulatory announcements' },
  },
};
const FIRST = {
  'dbg-ad-hoc-de': ['2026-11-27', 'Deutsche Börse AG: Deutsche Börse Group erhält Freigabe der Europäischen Kommission für Allfunds-Akquisition ohne Auflagen oder Bedingungen', ['Ad-hoc-Meldung']],
  'dbg-ad-hoc-en': ['2026-11-27', 'Deutsche Börse AG: Deutsche Börse Group Receives Unconditional Clearance of Allfunds Acquisition from European Commission', ['Ad-hoc announcement']],
  'dbg-voting-rights-de': ['2026-11-17', 'Massachusetts Financial Services Company, Boston, Massachusetts, Vereinigte Staaten von Amerika', []],
  'dbg-voting-rights-en': ['2026-11-17', 'Massachusetts Financial Services Company, Boston, Massachusetts, Vereinigte Staaten von Amerika', []],
  'dbg-regulatory-de': ['2026-09-17', 'Deutsche Börse AG: Vorabbekanntmachung über die Veröffentlichung von Quartalsberichten und Quartals-/Zwischenmitteilungen', ['Regulatorische Meldung']],
  'dbg-regulatory-en': ['2026-09-17', 'Deutsche Börse AG: Preliminary announcement of the publication of quarterly reports and quarterly/interim statements', ['Regulatory announcement']],
};

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    return respond(url, init);
  };
  return calls;
}

test('parseNews reads the IR lists (same markup as the press releases): date, title, tags, absolute link', () => {
  Object.entries(FIRST).forEach(([name, [date, title, tags]]) => {
    const source = name.replace(/-(de|en)$/, '');
    const items = parseNews(source, fixture(`${name}.html`));
    assert.equal(items.length, 10, name);
    // topic and teaser since order 124 (test/dbg-edge-ir-topic.test.mjs)
    assert.deepEqual({
      ...items[0], url: undefined, topic: undefined, teaser: undefined,
    }, {
      source, date, title, url: undefined, tags, topic: undefined, teaser: undefined,
    }, name);
    assert.ok(items.every((i) => i.url.startsWith(IR[source][name.slice(-2)])), `${name}: links under the list page`);
    assert.ok(items.every((i, k) => !k || items[k - 1].date >= i.date), `${name}: newest first`);
  });
});

Object.entries(IR).forEach(([source, def]) => ['de', 'en'].forEach((lang) => {
  test(`GET /api/news?source=${source}&lang=${lang} reads the ${lang === 'de' ? 'German' : 'English'} www list`, async () => {
    const calls = withFetch(() => new Response(fixture(`${source}-${lang}.html`)));
    const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/news?source=${source}&limit=5&lang=${lang}`), env);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.items.length, 5);
    assert.equal(body.items[0].title, FIRST[`${source}-${lang}`][1]);
    assert.ok(body.items.every((i) => i.source === source));
    assert.equal(body.meta.source, def.name.en, 'meta.source is English; German pages map it (scripts/source-names.js)');
    assert.equal(body.meta.mock, false);
    // the list page first; since order 114 its search action is found in these saved pages too
    // (under the list's path), so the pages of 50 follow (here the same short page: paging ends)
    const www = calls.filter((c) => c.startsWith(W));
    assert.equal(www[0], def[lang]);
    www.slice(1).forEach((c) => assert.ok(c.startsWith(`${def[lang]}/`) && c.includes('!search?query=&hitsPerPage=50&pageNum='), c));
  });
}));

test('the IR sources have the public lists\' cache windows and their own cache keys', () => {
  const u = (q) => new URL(`https://deutsche-boerse.goeslive.today/api/news${q}`);
  Object.keys(IR).forEach((source) => {
    assert.deepEqual(newsWindows(u(`?source=${source}`)), { freshMs: 300000, staleMs: 1800000 });
    // since order 91 without the limit: one entry serves every limit
    assert.equal(newsCacheKey(u(`?source=${source}&limit=5&lang=de`)), `source=${source}&lang=de`);
  });
});

test('RSS: the channel of an IR source is named in the page language', async () => {
  Object.entries(IR).forEach(([source, def]) => {
    assert.equal(rssChannel([source], 'de').title, def.name.de);
    assert.equal(rssChannel([source], 'en').title, def.name.en);
  });
  withFetch(() => new Response(fixture('dbg-ad-hoc-de.html')));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-ad-hoc&lang=de'), env);
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.match(xml, /<title>Ad-hoc-Meldungen der Deutsche Börse<\/title>/);
  assert.match(xml, /<language>de-DE<\/language>/);
  assert.equal((xml.match(/<item>/g) || []).length, 10);
});

test('source=all stays circulars, press releases and feed imports (no IR lists)', async () => {
  const calls = withFetch((url) => new Response(url.includes('eurex.com') ? fixture('eurex-circulars.html') : fixture('dbg-press-en.html')));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=all&limit=5&lang=en'), env);
  assert.equal(res.status, 200);
  assert.ok(!calls.some((c) => c.includes('/investor-relations/')));
});

// order 64: the IR list pages are on the showcase (published 1 Dec 2026, 09:30)
const LIST_PAGES = {
  'dbg-ad-hoc': ['ad-hoc-meldungen', 'ad-hoc-announcements'],
  'dbg-voting-rights': ['stimmrechtsmitteilungen', 'notifications-of-major-holdings'],
  'dbg-regulatory': ['sonstige-regulatorische-meldungen', 'other-regulatory-announcements'],
};

test('RSS: the channel of one IR source links its list page on the showcase, in the page language', () => {
  Object.entries(LIST_PAGES).forEach(([source, [de, en]]) => {
    assert.equal(rssChannel([source], 'de').path, `/dbg-de/investor-relations/mitteilungen-und-services/${de}`);
    assert.equal(rssChannel([source], 'en').path, `/dbg-en/investor-relations/announcements-and-services/${en}`);
  });
  assert.equal(rssChannel(['dbg-press'], 'de').path, '/dbg-de/media', 'other feeds keep the media page');
  assert.equal(rssChannel(['eurex-circulars', 'dbg-press', 'feeds'], 'en').path, '/dbg-en/media');
});

test('RSS: GET /api/news.rss?source=dbg-voting-rights&lang=en links the English list page', async () => {
  withFetch(() => new Response(fixture('dbg-voting-rights-en.html')));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-voting-rights&lang=en'), env);
  const xml = await res.text();
  assert.match(xml, /<title>Deutsche Börse notifications of major holdings<\/title><link>https:\/\/deutsche-boerse\.goeslive\.today\/dbg-en\/investor-relations\/announcements-and-services\/notifications-of-major-holdings<\/link>/);
});
