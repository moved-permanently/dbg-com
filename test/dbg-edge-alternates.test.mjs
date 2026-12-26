/* order 134: hreflang alternates of the group pages from the language map: in the server-rendered head, in /api/content and GraphQL, in the sitemap */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { languagePair, languageTargets } from '../blocks/header/lang-switch.js';
import {
  alternatesOf, headLinks, injectIntoHead, sitemapAlternates, resetLanguageMap, sitemapPagesOnly,
} from '../tools/workers/dbg-edge/src/alternates.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { SCHEMA_SDL } from '../tools/workers/dbg-edge/src/api/graphql-sdl.js';
import { alternatesProblems } from '../tools/smoke/checks.mjs';

const MAP = JSON.parse(readFileSync(new URL('./fixtures/api/language-map-live.json', import.meta.url), 'utf8'));
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const G = 'https://deutsche-boerse.goeslive.today';
const ROWS = [
  { de: '/dbg-de', en: '/dbg-en' },
  { de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' },
  { de: '/dbg-de/maerkte-services/ims/', en: '/dbg-en/markets-services/ims/' },
];
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const page = (title, extra = '') => `<!DOCTYPE html>
<html>
  <head>
    <title>${title}</title>
    <link rel="canonical" href="${G}/x">
    ${extra}<meta name="viewport" content="width=device-width, initial-scale=1">
  </head>
  <body><header></header><main><div><h1>${title}</h1></div></main><footer></footer></body>
</html>
`;

/** origins that answer pages, the sitemap and the language map (`map` a function for delays and failures) */
function origins({ map = async () => Response.json({ data: ROWS }), html = page('T'), sitemap = '' } = {}) {
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    if (url.endsWith('/language-map.json')) return map(url);
    if (url.includes('/sitemap.xml')) return new Response(sitemap, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
    if (url.endsWith('.json')) return Response.json({ data: [] });
    if (url.includes('/nope')) return new Response('<html><head></head><body>404</body></html>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
    // a page in small chunks, </head> split across two of them
    const bytes = new TextEncoder().encode(html);
    const body = new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
        c.close();
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': String(bytes.length), 'last-modified': 'Wed, 02 Dec 2026 05:25:25 GMT' } });
  };
  return calls;
}
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const get = (path, { host = G, method = 'GET', env = {} } = {}) => worker.fetch(new Request(`${host}${path}`, { method }), { ORIGINS, ...env }, ctx);
const headOf = async (res) => (await res.text()).split('</head>')[0];
const links = (head) => [...head.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);

test('languagePair: the twin from the map, both ways, index pages as rows written as one; none without a row; the switch keeps its fallback', () => {
  assert.deepEqual(languagePair(ROWS, '/dbg-de/ueber-uns'), { de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' });
  assert.deepEqual(languagePair(ROWS, '/dbg-en/about-us/'), { de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' });
  assert.deepEqual(languagePair(ROWS, '/dbg-en/markets-services/ims/'), { de: '/dbg-de/maerkte-services/ims/', en: '/dbg-en/markets-services/ims/' });
  assert.equal(languagePair(ROWS, '/dbg-en/markets-services/ims'), null, 'the page /x is not the index page /x/');
  assert.equal(languagePair(ROWS, '/dbg-de/nur-deutsch'), null);
  assert.equal(languagePair(ROWS, '/ex-en/markets'), null);
  assert.equal(languagePair([{ de: '/dbg-de/a', en: '' }], '/dbg-de/a'), null);
  assert.deepEqual(languageTargets(ROWS, '/dbg-de/nur-deutsch'), { de: '/dbg-de/nur-deutsch', en: '/dbg-en' }, 'the switch still falls back to the homepage');
  assert.deepEqual(languagePair(MAP.data, '/dbg-de/ueber-uns'), { de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' }, 'the live map');
});

test('alternatesOf and headLinks: de, en and x-default (the German page, where / leads), absolute on the brand host', () => {
  const alts = alternatesOf({ de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' }, 'deutsche-boerse.goeslive.today');
  assert.deepEqual(alts, [
    { lang: 'de', path: '/dbg-de/ueber-uns', url: `${G}/dbg-de/ueber-uns` },
    { lang: 'en', path: '/dbg-en/about-us', url: `${G}/dbg-en/about-us` },
  ]);
  assert.equal(headLinks(alts), `<link rel="alternate" hreflang="de" href="${G}/dbg-de/ueber-uns">\n<link rel="alternate" hreflang="en" href="${G}/dbg-en/about-us">\n<link rel="alternate" hreflang="x-default" href="${G}/dbg-de/ueber-uns">\n`);
  assert.equal(headLinks([]), '');
  assert.match(headLinks(alternatesOf({ de: '/dbg-de/a"b', en: '/dbg-en/<x>' }, 'h')), /href="https:\/\/h\/dbg-de\/a%22b"[\s\S]*href="https:\/\/h\/dbg-en\/%3Cx%3E"/, 'nothing breaks out of the attribute');
});

test('injectIntoHead: before the first </head>, across chunk borders, once; a head that has hreflang links already, or none within 64 KB, passes as it is', async () => {
  const run = async (html, markup, size = 5) => {
    const bytes = new TextEncoder().encode(html);
    const src = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } });
    return new Response(injectIntoHead(src, markup)).text();
  };
  assert.equal(await run('<html><head><title>x</title></head><body></head></body>', '<link>'), '<html><head><title>x</title><link></head><body></head></body>');
  assert.equal(await run('<html><HEAD></HEAD></html>', '<link>'), '<html><HEAD><link></HEAD></html>');
  const had = '<html><head><link rel="alternate" hreflang="de" href="/a"></head></html>';
  assert.equal(await run(had, '<link>'), had);
  const long = `<html><head>${'x'.repeat(70000)}</head></html>`;
  assert.equal(await run(long, '<link>', 4096), long);
  assert.equal(await run('<html><body>no head</body></html>', '<link>'), '<html><body>no head</body></html>');
  assert.equal(await run('Grüße <head>ü</head>ü', '<l>', 3), 'Grüße <head>ü<l></head>ü', 'multi-byte characters across chunks');
});

test('a group page with a twin: three alternates in the served head, the canonical as it was, the body intact; the twin points back', async () => {
  resetLanguageMap();
  origins();
  const res = await get('/dbg-de/ueber-uns');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-length'), null, 'the length changed');
  const text = await res.text();
  const head = text.split('</head>')[0];
  assert.deepEqual(links(head), [['de', `${G}/dbg-de/ueber-uns`], ['en', `${G}/dbg-en/about-us`], ['x-default', `${G}/dbg-de/ueber-uns`]]);
  assert.match(head, new RegExp(`<link rel="canonical" href="${G}/x">`), 'the canonical untouched');
  assert.match(text, /<main><div><h1>T<\/h1><\/div><\/main><footer><\/footer><\/body>\n<\/html>\n$/);
  const back = links(await headOf(await get('/dbg-en/about-us')));
  assert.deepEqual(back, [['de', `${G}/dbg-de/ueber-uns`], ['en', `${G}/dbg-en/about-us`], ['x-default', `${G}/dbg-de/ueber-uns`]]);
  assert.equal(links(await headOf(await get('/dbg-de/maerkte-services/ims/'))).length, 3, 'an index page');
});

test('no alternates: a page without a twin, Eurex, a 404, HEAD, JSON, code', async () => {
  resetLanguageMap();
  origins();
  assert.deepEqual(links(await headOf(await get('/dbg-de/nur-deutsch'))), []);
  assert.deepEqual(links(await headOf(await get('/ex-en/markets', { host: 'https://eurex.goeslive.today' }))), []);
  assert.deepEqual(links(await headOf(await get('/dbg-de/ueber-uns', { host: 'https://eurex.goeslive.today' }))), [], 'the Eurex host never');
  const nope = await get('/dbg-de/nope');
  assert.equal(nope.status, 404);
  assert.deepEqual(links(await headOf(nope)), []);
  const head = await get('/dbg-de/ueber-uns', { method: 'HEAD' });
  assert.equal(head.status, 200);
  const json = await get('/dbg-de/ueber-uns.json');
  assert.doesNotMatch(await json.text(), /hreflang/);
});

test('a failed language map leaves the page as it is: an error, a 500, not JSON', async () => {
  for (const map of [async () => { throw new Error('down'); }, async () => new Response('x', { status: 500 }), async () => new Response('<html>')]) {
    resetLanguageMap();
    origins({ map });
    // eslint-disable-next-line no-await-in-loop
    const res = await get('/dbg-de/ueber-uns');
    assert.equal(res.status, 200);
    // eslint-disable-next-line no-await-in-loop
    const text = await res.text();
    assert.equal(links(text).length, 0);
    assert.match(text, /<h1>T<\/h1>/);
  }
});

test('a slow language map does not hold the page beyond the budget; the read finishes in the background and the next page has them', async () => {
  resetLanguageMap();
  const calls = origins({ map: async () => { await sleep(300); return Response.json({ data: ROWS }); } });
  const env = { LANGUAGE_MAP_BUDGET_MS: '40' };
  const started = Date.now();
  const res = await get('/dbg-de/ueber-uns', { env });
  const text = await res.text();
  const ms = Date.now() - started;
  assert.ok(ms < 200, `${ms} ms with a map that takes 300 ms and a budget of 40 ms`);
  assert.equal(links(text).length, 0);
  await Promise.all(waits.splice(0));
  const again = await get('/dbg-en/about-us', { env });
  assert.equal(links(await again.text()).length, 3, 'from the isolate\'s copy');
  assert.equal(calls.filter((u) => u.endsWith('/language-map.json')).length, 1, 'one read for both');
});

test('a map read whose request has ended holds no other request: the runtime never settles its promise', async () => {
  resetLanguageMap();
  let reads = 0;
  origins({ map: async () => { reads += 1; return reads === 1 ? new Promise(() => {}) : Response.json({ data: ROWS }); } });
  const env = { ORIGINS };
  const kept = [];
  const nope = await worker.fetch(new Request(`${G}/dbg-de/nope`), env, { waitUntil: (p) => kept.push(p) });
  assert.equal(nope.status, 404, 'answered without waiting for the map');
  assert.equal(kept.length, 1, 'its read is kept alive after the answer');
  const res = await worker.fetch(new Request(`${G}/dbg-de/ueber-uns`), env, { waitUntil() {} });
  assert.equal(res.status, 200);
  assert.equal(links(await headOf(res)).length, 3, 'from a read of its own');
});

test('the map is read the way the language switch and the search read it: from the group origin through the Cloudflare cache, kept 300 s', async () => {
  resetLanguageMap();
  const seen = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.endsWith('/language-map.json')) { seen.push({ url, cf: init?.cf }); return Response.json({ data: ROWS }); }
    return new Response(page('T'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  await (await get('/dbg-de/ueber-uns')).text();
  await (await get('/dbg-de')).text();
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://main--dbg-com--moved-permanently.aem.live/language-map.json');
  assert.equal(seen[0].cf.cacheTtlByStatus['200-299'], 300);
});

const SITEMAP = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${G}/dbg-de/ueber-uns</loc>
    <lastmod>2026-12-01</lastmod>
  </url>
  <url>
    <loc>${G}/dbg-en/about-us</loc>
    <lastmod>2026-12-01</lastmod>
  </url>
  <url>
    <loc>${G}/dbg-de/maerkte-services/ims/</loc>
  </url>
  <url>
    <loc>${G}/dbg-de/nur-deutsch</loc>
  </url>
  <url>
    <loc>${G}/migration-status</loc>
  </url>
</urlset>
`;

test('sitemapAlternates: xhtml:link for de, en and x-default on both twins, only when both are in the sitemap', () => {
  const xml = sitemapAlternates(SITEMAP, ROWS, 'deutsche-boerse.goeslive.today');
  const blocks = xml.split('<url>').slice(1);
  const altsOf = (b) => [...b.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)].map((m) => [m[1], m[2]]);
  const pair = [['de', `${G}/dbg-de/ueber-uns`], ['en', `${G}/dbg-en/about-us`], ['x-default', `${G}/dbg-de/ueber-uns`]];
  assert.deepEqual(altsOf(blocks[0]), pair);
  assert.deepEqual(altsOf(blocks[1]), pair);
  assert.deepEqual(altsOf(blocks[2]), [], 'its twin is not in the sitemap');
  assert.deepEqual(altsOf(blocks[3]), []);
  assert.deepEqual(altsOf(blocks[4]), []);
  assert.match(blocks[0], /<lastmod>2026-12-01<\/lastmod>/);
  assert.equal(sitemapAlternates(xml, ROWS, 'deutsche-boerse.goeslive.today'), xml, 'twice is once');
  const bare = sitemapAlternates(SITEMAP.replace(' xmlns:xhtml="http://www.w3.org/1999/xhtml"', ''), ROWS, 'deutsche-boerse.goeslive.today');
  assert.match(bare, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9" xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml">/);
  assert.equal(sitemapAlternates('not xml', ROWS, 'h'), 'not xml');
});

test('GET /sitemap.xml on the brand host carries them; the Eurex sitemap and a failed map leave it as it is, pages only (order 149: /migration-status, which the query index leaves out, is dropped)', async () => {
  resetLanguageMap();
  origins({ sitemap: SITEMAP });
  const res = await get('/sitemap.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/xml/);
  assert.equal((await res.text()).match(/<xhtml:link /g).length, 6);
  assert.equal(await (await get('/sitemap.xml', { host: 'https://eurex.goeslive.today' })).text(), sitemapPagesOnly(SITEMAP));
  assert.doesNotMatch(sitemapPagesOnly(SITEMAP), /migration-status/);
  resetLanguageMap();
  origins({ sitemap: SITEMAP, map: async () => new Response('', { status: 503 }) });
  assert.equal(await (await get('/sitemap.xml')).text(), sitemapPagesOnly(SITEMAP));
});

test('GET /api/content/{path} has alternates (lang, path, url) from the same map; none without a twin and on Eurex', async () => {
  resetLanguageMap();
  origins({ html: page('Über uns') });
  const body = await (await get('/api/content/dbg-de/ueber-uns')).json();
  assert.deepEqual(body.alternates, [
    { lang: 'de', path: '/dbg-de/ueber-uns', url: `${G}/dbg-de/ueber-uns` },
    { lang: 'en', path: '/dbg-en/about-us', url: `${G}/dbg-en/about-us` },
  ]);
  assert.deepEqual((await (await get('/api/content/dbg-de/nur-deutsch')).json()).alternates, []);
  assert.deepEqual((await (await get('/api/content/ex-en/markets', { host: 'https://eurex.goeslive.today' })).json()).alternates, []);
  resetLanguageMap();
  origins({ html: page('Über uns'), map: async () => { throw new Error('down'); } });
  const failed = await get('/api/content/dbg-de/ueber-uns');
  assert.equal(failed.status, 200, 'a failed map never fails the answer');
  assert.deepEqual((await failed.json()).alternates, []);
});

test('GraphQL page(path:) { alternates { lang path url } }', async () => {
  resetLanguageMap();
  origins({ html: page('Über uns') });
  const query = '{ page(path: "/dbg-en/about-us") { path alternates { lang path url } } }';
  const res = await worker.fetch(new Request(`${G}/api/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) }), { ORIGINS }, ctx);
  const body = await res.json();
  assert.equal(body.errors, undefined, JSON.stringify(body.errors));
  assert.deepEqual(body.data.page.alternates, [
    { lang: 'DE', path: '/dbg-de/ueber-uns', url: `${G}/dbg-de/ueber-uns` },
    { lang: 'EN', path: '/dbg-en/about-us', url: `${G}/dbg-en/about-us` },
  ]);
});

test('OpenAPI and the schema describe them', () => {
  const content = OPENAPI.components.schemas.Content;
  assert.ok(content.required.includes('alternates'));
  assert.deepEqual(OPENAPI.components.schemas.Alternate.required, ['lang', 'path', 'url']);
  assert.match(SCHEMA_SDL, /type Alternate \{[\s\S]*lang: Lang!\n[\s\S]*path: String!\n[\s\S]*url: String!/);
  assert.match(SCHEMA_SDL, /type Page \{[\s\S]*alternates: \[Alternate!\]!/);
});

test('alternatesProblems (readiness): both alternates and the x-default in a page\'s head', () => {
  const pair = { de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' };
  const host = 'deutsche-boerse.goeslive.today';
  const good = `<html><head>${headLinks(alternatesOf(pair, host))}</head><body><a hreflang="x"></a></body></html>`;
  assert.deepEqual(alternatesProblems(good, pair, host), []);
  assert.deepEqual(alternatesProblems('<html><head></head></html>', pair, host), ['no hreflang="de"', 'no hreflang="en"', 'no hreflang="x-default"']);
  assert.deepEqual(alternatesProblems(`<html><head></head><body>${headLinks(alternatesOf(pair, host))}</body></html>`, pair, host).length, 3, 'only the head counts');
  assert.deepEqual(alternatesProblems(good.replace('/dbg-en/about-us', '/dbg-en/x'), pair, host), [`hreflang="en" is ${G}/dbg-en/x, want ${G}/dbg-en/about-us`]);
});
