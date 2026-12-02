/* order 138: German Eurex pages under /ex-de: lang de, Eurex alternates from the Eurex language map (x-default the English page), search by language; nothing changes while the map is empty */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { languagePair } from '../blocks/header/lang-switch.js';
import { languageView, prepare } from '../blocks/site-search/search.js';
import {
  folderPair, headLinks, alternatesOf, sitemapAlternates, resetLanguageMap,
} from '../tools/workers/dbg-edge/src/alternates.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { SCHEMA_SDL } from '../tools/workers/dbg-edge/src/api/graphql-sdl.js';
import { alternatesProblems, eurexPair } from '../tools/smoke/checks.mjs';

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const G = 'https://deutsche-boerse.goeslive.today';
const E = 'https://eurex.goeslive.today';
const GROUP_MAP = JSON.parse(readFileSync(new URL('./fixtures/api/language-map-live.json', import.meta.url), 'utf8')).data;
const EUREX_ROWS = [
  { de: '/ex-de', en: '/ex-en' },
  { de: '/ex-de/maerkte/clearing', en: '/ex-en/markets/clearing' },
  { de: '/ex-de/handel/', en: '/ex-en/trade/' },
];
const GROUP_ROWS = [{ de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' }];
const INDEX = {
  eurex: [
    { path: '/ex-en/markets/clearing', title: 'Clearing at Eurex', lang: 'en' },
    { path: '/ex-de/maerkte/clearing', title: 'Clearing bei Eurex', lang: 'de' },
    { path: '/ex-en/clearing-only-english', title: 'Clearing membership', lang: 'en' },
    { path: '/ex-de/clearing-nur-deutsch', title: 'Clearing Mitgliedschaft', lang: 'de' },
  ],
  dbg: [{ path: '/dbg-de/ueber-uns', title: 'Über uns', lang: 'de' }, { path: '/dbg-en/about-us', title: 'About us', lang: 'en' }],
};
const page = (title) => `<!DOCTYPE html>\n<html>\n<head>\n<title>${title}</title>\n<link rel="canonical" href="${E}/x">\n</head>\n<body><main><div><h1>${title}</h1></div></main></body>\n</html>\n`;

function origins({ eurexRows = EUREX_ROWS, sitemap = '' } = {}) {
  const maps = [];
  globalThis.fetch = async (req) => {
    const url = new URL(typeof req === 'string' ? req : req.url);
    const brand = url.hostname.includes('dbg-eurex') ? 'eurex' : 'dbg';
    if (url.pathname === '/language-map.json') { maps.push(url.hostname); return Response.json({ data: brand === 'eurex' ? eurexRows : GROUP_ROWS }); }
    if (url.pathname === '/query-index.json') return Response.json({ data: INDEX[brand].map((r) => ({ ...r, description: '', lastModified: '1764600000', type: 'page' })) });
    if (url.pathname === '/sitemap.xml') return new Response(sitemap, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
    if (url.pathname.endsWith('.json')) return Response.json({ data: [] });
    return new Response(page(`Page ${url.pathname}`), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  return maps;
}
const ctx = { waitUntil: () => {} };
const get = (url) => worker.fetch(new Request(url), { ORIGINS }, ctx);
const links = (html) => [...String(html).split('</head>')[0].matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);

test('folderPair: the language switch\'s lookup for any brand folder; for dbg exactly languagePair, over the live group map', () => {
  assert.deepEqual(folderPair(EUREX_ROWS, '/ex-de/maerkte/clearing', 'ex'), { de: '/ex-de/maerkte/clearing', en: '/ex-en/markets/clearing' });
  assert.deepEqual(folderPair(EUREX_ROWS, '/ex-en/markets/clearing/', 'ex'), { de: '/ex-de/maerkte/clearing', en: '/ex-en/markets/clearing' });
  assert.deepEqual(folderPair(EUREX_ROWS, '/ex-en/trade/', 'ex'), { de: '/ex-de/handel/', en: '/ex-en/trade/' });
  assert.equal(folderPair(EUREX_ROWS, '/ex-en/trade', 'ex'), null, 'the page /x is not the index page /x/');
  assert.equal(folderPair(EUREX_ROWS, '/ex-en/other', 'ex'), null);
  assert.equal(folderPair(EUREX_ROWS, '/dbg-de/ueber-uns', 'ex'), null, 'another brand\'s folder');
  assert.equal(folderPair(GROUP_MAP, '/ex-en', 'dbg'), null);
  const paths = [...GROUP_MAP.flatMap((r) => [r.de, r.en]), '/dbg-de/nur-deutsch', '/dbg-en/x/', '/dbg-de', '/ex-en', '/'];
  paths.forEach((p) => assert.deepEqual(folderPair(GROUP_MAP, p, 'dbg'), languagePair(GROUP_MAP, p), p));
});

test('headLinks: x-default is the brand\'s own (Eurex: the English page)', () => {
  const alts = alternatesOf({ de: '/ex-de', en: '/ex-en' }, 'eurex.goeslive.today');
  assert.match(headLinks(alts, 'en'), /hreflang="x-default" href="https:\/\/eurex\.goeslive\.today\/ex-en"/);
  assert.match(headLinks(alts), /hreflang="x-default" href="https:\/\/eurex\.goeslive\.today\/ex-de"/, 'the default stays the German page (the group)');
});

test('the Eurex head: de, en and x-default (English) for a page with a twin, both ways; none without one; the group as before', async () => {
  resetLanguageMap();
  const maps = origins();
  const want = [['de', `${E}/ex-de/maerkte/clearing`], ['en', `${E}/ex-en/markets/clearing`], ['x-default', `${E}/ex-en/markets/clearing`]];
  assert.deepEqual(links(await (await get(`${E}/ex-de/maerkte/clearing`)).text()), want);
  assert.deepEqual(links(await (await get(`${E}/ex-en/markets/clearing`)).text()), want);
  assert.deepEqual(links(await (await get(`${E}/ex-en/trade/`)).text()).map(([l]) => l), ['de', 'en', 'x-default']);
  assert.deepEqual(links(await (await get(`${E}/ex-en/clearing-only-english`)).text()), []);
  assert.deepEqual(links(await (await get(`${G}/dbg-de/ueber-uns`)).text()).at(-1), ['x-default', `${G}/dbg-de/ueber-uns`]);
  assert.deepEqual(links(await (await get(`${G}/ex-en/markets/clearing`)).text()), [], 'Eurex paths on the group host: nothing');
  assert.deepEqual([...new Set(maps)].sort(), ['main--dbg-com--moved-permanently.aem.live', 'main--dbg-eurex--moved-permanently.aem.live']);
  assert.equal(maps.length, 2, 'each map read once, kept per brand');
});

test('today: the Eurex map is empty, so Eurex pages, the sitemap and the API answer as before', async () => {
  resetLanguageMap();
  const sitemap = `<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n  <url>\n    <loc>${E}/ex-en</loc>\n  </url>\n</urlset>\n`;
  origins({ eurexRows: [], sitemap });
  assert.deepEqual(links(await (await get(`${E}/ex-en`)).text()), []);
  assert.equal(await (await get(`${E}/sitemap.xml`)).text(), sitemap);
  assert.deepEqual((await (await get(`${E}/api/content/ex-en`)).json()).alternates, []);
});

const EUREX_SITEMAP = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${E}/ex-en/markets/clearing</loc>
  </url>
  <url>
    <loc>${E}/ex-de/maerkte/clearing</loc>
  </url>
  <url>
    <loc>${E}/ex-en</loc>
  </url>
</urlset>
`;

test('the Eurex sitemap: xhtml:link on both twins when both are in it, x-default English; a pair with one page missing gets none', async () => {
  const xml = sitemapAlternates(EUREX_SITEMAP, EUREX_ROWS, 'eurex.goeslive.today', 'eurex');
  const blocks = xml.split('<url>').slice(1);
  const alts = (b) => [...b.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  const pair = [['de', `${E}/ex-de/maerkte/clearing`], ['en', `${E}/ex-en/markets/clearing`], ['x-default', `${E}/ex-en/markets/clearing`]];
  assert.deepEqual(alts(blocks[0]), pair);
  assert.deepEqual(alts(blocks[1]), pair);
  assert.deepEqual(alts(blocks[2]), [], '/ex-de is not in the sitemap');
  resetLanguageMap();
  origins({ sitemap: EUREX_SITEMAP });
  assert.equal(((await (await get(`${E}/sitemap.xml`)).text()).match(/<xhtml:link /g) || []).length, 6);
});

test('/api/content on the Eurex host: /ex-de pages are lang de, with their Eurex alternates; /ex-en en', async () => {
  resetLanguageMap();
  origins();
  const de = await (await get(`${E}/api/content/ex-de/maerkte/clearing`)).json();
  assert.equal(de.lang, 'de');
  assert.deepEqual(de.alternates, [
    { lang: 'de', path: '/ex-de/maerkte/clearing', url: `${E}/ex-de/maerkte/clearing` },
    { lang: 'en', path: '/ex-en/markets/clearing', url: `${E}/ex-en/markets/clearing` },
  ]);
  const en = await (await get(`${E}/api/content/ex-en/markets/clearing`)).json();
  assert.deepEqual([en.lang, en.alternates.length], ['en', 2]);
  assert.deepEqual((await (await get(`${E}/api/content/ex-de/nichts`)).json()).alternates, []);
});

test('GraphQL page(path:) for an /ex-de page: lang DE, alternates on the Eurex host', async () => {
  resetLanguageMap();
  origins();
  const query = '{ page(path: "/ex-de/maerkte/clearing") { path lang brand alternates { lang path url } } }';
  const res = await worker.fetch(new Request(`${G}/api/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) }), { ORIGINS }, ctx);
  const body = await res.json();
  assert.equal(body.errors, undefined, JSON.stringify(body.errors));
  assert.deepEqual(body.data.page, {
    path: '/ex-de/maerkte/clearing',
    lang: 'DE',
    brand: 'EUREX',
    alternates: [
      { lang: 'DE', path: '/ex-de/maerkte/clearing', url: `${E}/ex-de/maerkte/clearing` },
      { lang: 'EN', path: '/ex-en/markets/clearing', url: `${E}/ex-en/markets/clearing` },
    ],
  });
});

test('languageView: Eurex pages by language; a German page never in an English search, an English one in a German search unless its German twin is there', () => {
  const entries = prepare(INDEX.eurex.map((r) => ({ ...r, brand: 'eurex' })));
  const twins = new Map(EUREX_ROWS.flatMap((r) => [[r.de, r.en], [r.en, r.de]]));
  const paths = (lang) => languageView(entries, lang, twins).map((e) => [e.item.path, e.other]);
  assert.deepEqual(paths('de'), [['/ex-de/maerkte/clearing', false], ['/ex-en/clearing-only-english', false], ['/ex-de/clearing-nur-deutsch', false]]);
  assert.deepEqual(paths('en'), [['/ex-en/markets/clearing', false], ['/ex-en/clearing-only-english', false]]);
  const today = prepare([{ path: '/ex-en/x', title: 'X', lang: 'en', brand: 'eurex' }]);
  assert.deepEqual(languageView(today, 'de', new Map()).map((e) => [e.item.path, e.other]), [['/ex-en/x', false]], 'today: Eurex English pages in a German search as before');
});

test('/api/search: lang de on the Eurex brand finds the /ex-de pages (lang de), lang en does not; twins from the Eurex map', async () => {
  resetLanguageMap();
  origins();
  const hits = async (lang) => (await (await get(`${E}/api/search?q=clearing&brand=eurex&lang=${lang}`)).json()).items.map((i) => [i.path, i.lang]);
  assert.deepEqual((await hits('de')).sort(), [['/ex-de/clearing-nur-deutsch', 'de'], ['/ex-de/maerkte/clearing', 'de'], ['/ex-en/clearing-only-english', 'en']]);
  assert.deepEqual((await hits('en')).sort(), [['/ex-en/clearing-only-english', 'en'], ['/ex-en/markets/clearing', 'en']]);
  const index = await (await get(`${E}/api/search-index.json?brand=eurex`)).json();
  assert.equal(index.items.find((i) => i.path === '/ex-de/maerkte/clearing').lang, 'de');
  const yaml = readFileSync(new URL('../helix-query.yaml', import.meta.url), 'utf8');
  const pattern = /lang:\n\s+select: none\n\s+value: 'match\(path, "([^"]+)"\)'/.exec(yaml)[1];
  assert.equal(new RegExp(pattern).exec('/ex-de/maerkte/clearing')?.[1], 'de', 'the query index gives /ex-de pages lang de');
});

test('OpenAPI and the schema no longer say "none on Eurex"', () => {
  assert.match(OPENAPI.components.schemas.Alternate.description, /Eurex/);
  assert.doesNotMatch(OPENAPI.components.schemas.Alternate.description, /every Eurex page, has none/);
  assert.doesNotMatch(SCHEMA_SDL, /none on Eurex/);
  assert.match(SCHEMA_SDL, /Eurex language map/);
});

test('eurexPair and alternatesProblems (readiness): the first /ex-de pair of the Eurex map or null; x-default English', () => {
  assert.equal(eurexPair({ data: [] }), null);
  assert.equal(eurexPair(null), null);
  assert.equal(eurexPair({ data: [{ de: '', en: '/ex-en' }, { de: '/dbg-de/x', en: '/dbg-en/x' }] }), null);
  assert.deepEqual(eurexPair({ data: [{ de: '/ex-de/a', en: '/ex-en/a' }, { de: '/ex-de', en: '/ex-en' }] }), { de: '/ex-de/a', en: '/ex-en/a' });
  const pair = { de: '/ex-de/a', en: '/ex-en/a' };
  const host = 'eurex.goeslive.today';
  const html = `<html><head>${headLinks(alternatesOf(pair, host), 'en')}</head></html>`;
  assert.deepEqual(alternatesProblems(html, pair, host, { xDefault: 'en' }), []);
  assert.deepEqual(alternatesProblems(html, pair, host), [`hreflang="x-default" is ${E}/ex-en/a, want ${E}/ex-de/a`], 'the group default stays German');
});
