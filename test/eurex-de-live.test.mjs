/* order 149: German Eurex live, end to end: the sitemap lists pages only (no nav or footer fragments), the readiness check covers German Eurex, German circulars map to their German showcase copies once imported */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { sitemapPagesOnly, resetLanguageMap } from '../tools/workers/dbg-edge/src/alternates.js';
import { withShowcaseLinks } from '../tools/workers/dbg-edge/src/api/news.js';
import { eurexGermanProblems, eurexGermanIndexProblems } from '../tools/smoke/checks.mjs';

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const E = 'https://eurex.goeslive.today';
const url = (path, extra = '') => `  <url>\n    <loc>${E}${path}</loc>\n${extra}    <lastmod>2026-12-02</lastmod>\n  </url>\n`;
const SITEMAP = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${url('/ex-en')}${url('/nav')}${url('/footer')}${url('/ex-de')}${url('/ex-de/nav')}${url('/ex-de/footer')}${url('/ex-de/maerkte')}${url('/ex-en/markets')}${url('/library/blocks/cards')}${url('/drafts/x')}${url('/ex-en/demo/ab-test-variante-b')}</urlset>
`;
const locs = (xml) => [...xml.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);

test('sitemapPagesOnly: the paths the query index leaves out (nav, footer, library, drafts, variants) are not listed; pages keep their entry as it is', () => {
  const out = sitemapPagesOnly(SITEMAP);
  assert.deepEqual(locs(out), ['/ex-en', '/ex-de', '/ex-de/maerkte', '/ex-en/markets']);
  assert.match(out, /<url>\n {4}<loc>https:\/\/eurex\.goeslive\.today\/ex-de<\/loc>\n {4}<lastmod>2026-12-02<\/lastmod>\n {2}<\/url>/);
  assert.equal(sitemapPagesOnly(sitemapPagesOnly(SITEMAP)), out, 'twice is once');
  const clean = `<?xml version="1.0"?>\n<urlset>\n${url('/dbg-de')}</urlset>\n`;
  assert.equal(sitemapPagesOnly(clean), clean, 'nothing to drop: unchanged');
  assert.equal(sitemapPagesOnly('not xml'), 'not xml');
});

function origins({ rows }) {
  globalThis.fetch = async (req) => {
    const u = new URL(typeof req === 'string' ? req : req.url);
    if (u.pathname === '/language-map.json') return Response.json({ data: rows });
    if (u.pathname === '/sitemap.xml') return new Response(SITEMAP, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
    return new Response('', { status: 404 });
  };
}

test('GET /sitemap.xml on the Eurex host: pages only, the German pairs with their alternates; also while the map is empty', async () => {
  resetLanguageMap();
  origins({ rows: [{ de: '/ex-de', en: '/ex-en' }, { de: '/ex-de/maerkte', en: '/ex-en/markets' }] });
  const xml = await (await worker.fetch(new Request(`${E}/sitemap.xml`), { ORIGINS }, { waitUntil: () => {} })).text();
  assert.deepEqual(locs(xml), ['/ex-en', '/ex-de', '/ex-de/maerkte', '/ex-en/markets']);
  assert.equal((xml.match(/<xhtml:link /g) || []).length, 12, 'two pairs, both pages, de, en and x-default');
  resetLanguageMap();
  origins({ rows: [] });
  const empty = await (await worker.fetch(new Request(`${E}/sitemap.xml`), { ORIGINS }, { waitUntil: () => {} })).text();
  assert.deepEqual(locs(empty), ['/ex-en', '/ex-de', '/ex-de/maerkte', '/ex-en/markets']);
  assert.doesNotMatch(empty, /xhtml:link /);
});

test('withShowcaseLinks: a German circular links to its German showcase copy once it is indexed, to www\'s German page until then', () => {
  const item = { source: 'eurex-circulars', url: 'https://www.eurex.com/ex-de/ressourcen/rundschreiben/circular-5799388' };
  const without = withShowcaseLinks([item], { dbg: new Set(), eurex: new Set() })[0];
  assert.deepEqual([without.url, without.showcaseUrl], [item.url, null]);
  const imported = withShowcaseLinks([item], { dbg: new Set(), eurex: new Set(['/ex-de/ressourcen/rundschreiben/circular-5799388']) })[0];
  assert.equal(imported.showcaseUrl, `${E}/ex-de/ressourcen/rundschreiben/circular-5799388`);
});

test('eurexGermanProblems (readiness): the map has rows; the first pair\'s German page is lang de with its English alternate (content API)', () => {
  const pair = { de: '/ex-de/maerkte', en: '/ex-en/markets' };
  const content = { lang: 'de', alternates: [{ lang: 'de', path: '/ex-de/maerkte' }, { lang: 'en', path: '/ex-en/markets' }] };
  assert.deepEqual(eurexGermanProblems({ rows: [pair], content }), []);
  assert.deepEqual(eurexGermanProblems({ rows: [], content: null }), ['the Eurex language map has no rows']);
  assert.deepEqual(eurexGermanProblems({ rows: [pair], content: { lang: 'en', alternates: [] } }), ['/ex-de/maerkte answers lang en, want de', '/ex-de/maerkte has no English alternate /ex-en/markets']);
  assert.deepEqual(eurexGermanProblems({ rows: [pair], content: null }), ['/api/content/ex-de/maerkte did not answer']);
});

test('eurexGermanIndexProblems (readiness): /ex-de pages in the query index with lang de, every map pair in the sitemap with its alternates, no fragments listed', () => {
  const rows = [{ de: '/ex-de', en: '/ex-en' }];
  const index = [{ path: '/ex-de', lang: 'de' }, { path: '/ex-en', lang: 'en' }];
  const sitemap = `<url><loc>${E}/ex-de</loc><xhtml:link rel="alternate" hreflang="de" href="${E}/ex-de"/><xhtml:link rel="alternate" hreflang="en" href="${E}/ex-en"/><xhtml:link rel="alternate" hreflang="x-default" href="${E}/ex-en"/></url><url><loc>${E}/ex-en</loc><xhtml:link rel="alternate" hreflang="de" href="${E}/ex-de"/></url>`;
  assert.deepEqual(eurexGermanIndexProblems({ index, sitemap, rows, minPages: 1 }).problems, []);
  assert.equal(eurexGermanIndexProblems({ index, sitemap, rows, minPages: 1 }).pages, 1);
  const bad = eurexGermanIndexProblems({
    index: [{ path: '/ex-de', lang: 'en' }], sitemap: `${sitemap}<url><loc>${E}/ex-de/nav</loc></url>`, rows: [...rows, { de: '/ex-de/x', en: '/ex-en/x' }], minPages: 2,
  }).problems;
  assert.deepEqual(bad, ['1 /ex-de pages in the index, want at least 2', '1 /ex-de pages with another lang than de', '1 map pairs without alternates in the sitemap (/ex-de/x)', 'the sitemap lists fragments: /ex-de/nav']);
});
