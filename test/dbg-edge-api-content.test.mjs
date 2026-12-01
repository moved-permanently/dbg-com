import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseNews } from '../tools/workers/dbg-edge/src/api/news.js';
import { pageToJson } from '../tools/workers/dbg-edge/src/api/content.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const env = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, init });
    return respond(url, init);
  };
  return calls;
}

test('parseNews reads Eurex circulars: date, number and title, categories, absolute link', () => {
  const items = parseNews('eurex-circulars', fixture('eurex-circulars.html'));
  assert.equal(items.length, 10);
  assert.equal(items[0].date, '2026-11-30');
  assert.match(items[0].title, /^082\/2026: Money Market Derivatives/);
  assert.equal(items[0].url, 'https://www.eurex.com/ex-en/find/circulars/circular-5789404');
  assert.deepEqual(items[0].tags, ['Products, Functionalities & Services', 'Market-Making & Liquidity Provisioning']);
  assert.equal(items[0].source, 'eurex-circulars');
});

test('parseNews reads Deutsche Börse press releases in English and German', () => {
  const en = parseNews('dbg-press', fixture('dbg-press-en.html'), 'en');
  assert.equal(en.length, 10);
  assert.deepEqual(en[0], {
    source: 'dbg-press',
    date: '2026-11-30',
    title: 'BKG Property Group Joins the Scale Segment of the Frankfurt Stock Exchange',
    url: 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/BKG-Property-Group-Joins-the-Scale-Segment-of-the-Frankfurt-Stock-Exchange-5664976',
    tags: ['Deutsche Börse'],
  });
  const de = parseNews('dbg-press', fixture('dbg-press-de.html'), 'de');
  assert.equal(de.length, 10);
  assert.match(de[0].url, /^https:\/\/www\.deutsche-boerse\.com\/dbg-de\/media\/news-stories\/media-releases\//);
  assert.match(de[0].date, /^2026-\d\d-\d\d$/);
});

test('GET /api/news?source=all merges both lists, newest first, limited', async () => {
  const calls = withFetch((url) => {
    if (url.includes('eurex.com')) return new Response(fixture('eurex-circulars.html'));
    if (url.includes('/dbg-de/')) return new Response(fixture('dbg-press-de.html'));
    return new Response(fixture('dbg-press-en.html'));
  });
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=all&limit=5&lang=de'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 5);
  const dates = body.items.map((i) => i.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.ok(calls.some((c) => c.url.includes('/dbg-de/media/news-stories/media-releases')));
  assert.equal(body.meta.mock, false);
  const bad = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=nope'), env);
  assert.equal(bad.status, 400);
});

test('GET /api/news.rss: the same news as RSS 2.0 for feed readers', async () => {
  withFetch((url) => (url.includes('/dbg-de/') ? new Response(fixture('dbg-press-de.html')) : new Response('x', { status: 404 })));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press&lang=de&limit=3'), env);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/rss\+xml/);
  assert.match(res.headers.get('cache-control'), /max-age=300\b/);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  const xml = await res.text();
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0">/);
  assert.match(xml, /<channel><title>Pressemitteilungen der Deutsche Börse<\/title>/, 'lang=de: the channel in German');
  assert.match(xml, /<description>Meldungen des Showcase der Deutsche Börse Group \(Demo, kein offizieller Kanal\)<\/description>/);
  assert.match(xml, /<language>de-DE<\/language>/);
  assert.match(xml, /<link>https:\/\/deutsche-boerse\.goeslive\.today\/dbg-de\/media<\/link>/);
  assert.equal((xml.match(/<item>/g) || []).length, 3);
  assert.match(xml, /<pubDate>\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT<\/pubDate>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/www\.deutsche-boerse\.com\//);
  assert.doesNotMatch(xml, /&(?!amp;|lt;|gt;|quot;|apos;|#)/, 'text and links are escaped');
  const bad = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news.rss?source=nope'), env);
  assert.equal(bad.status, 400);
});

test('GET /api/search-index.json merges both query indexes with brand and host URLs', async () => {
  const calls = withFetch((url) => {
    if (url.startsWith('https://main--dbg-com--moved-permanently.aem.live/query-index.json')) {
      return Response.json({ data: [{ path: '/dbg-de/media', title: 'Media', description: 'd', lastModified: '1796050000' }] });
    }
    if (url.startsWith('https://main--dbg-eurex--moved-permanently.aem.live/query-index.json')) {
      return Response.json({ data: [{ path: '/ex-en/markets', title: 'Markets', lastModified: '1796050001' }] });
    }
    return new Response('x', { status: 404 });
  });
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/api/search-index.json'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => [i.brand, i.url]), [
    ['dbg', 'https://deutsche-boerse.goeslive.today/dbg-de/media'],
    ['eurex', 'https://eurex.goeslive.today/ex-en/markets'],
  ]);
  assert.equal(body.items[0].lastModified, 1796050000);
  assert.equal(calls[0].init.cf.cacheTtlByStatus['200-299'], 30, 'a new page is searchable within about two minutes');
  assert.match(res.headers.get('cache-control'), /max-age=60\b/);
  const only = await (await worker.fetch(new Request('https://eurex.goeslive.today/api/search-index.json?brand=eurex'), env)).json();
  assert.deepEqual(only.items.map((i) => i.brand), ['eurex']);
});

test('search-index still answers when one brand has no index yet', async () => {
  withFetch((url) => (url.includes('dbg-eurex')
    ? new Response('nope', { status: 404 })
    : Response.json({ data: [{ path: '/dbg-de', title: 'Start' }] })));
  const body = await (await worker.fetch(new Request('https://eurex.goeslive.today/api/search-index.json'), env)).json();
  assert.equal(body.items.length, 1);
  assert.deepEqual(body.meta.missing, ['eurex']);
});

test('pageToJson: metadata, sections, default content, blocks with variants, rows and cells, section metadata', () => {
  const page = pageToJson(fixture('page-sample.html'), 'https://deutsche-boerse.goeslive.today/dbg-de/investor-relations');
  assert.equal(page.metadata.title, 'Investor Relations | Deutsche Börse Group');
  assert.equal(page.metadata.description, 'Aktie, Kennzahlen & Berichte');
  assert.equal(page.metadata.template, 'article');
  assert.equal(page.lang, 'de');
  assert.equal(page.sections.length, 2);
  const [first, second] = page.sections;
  assert.deepEqual(first.metadata, { style: 'highlight' });
  assert.equal(first.content[0].type, 'default');
  assert.match(first.content[0].html, /^<h1 id="investor-relations">Investor Relations<\/h1>/);
  assert.match(first.content[0].html, /src="https:\/\/deutsche-boerse\.goeslive\.today\/dbg-de\/media_1234567890123456789012345678901234567890a\.jpg\?width=750&amp;format=jpg"/);
  assert.deepEqual(first.content[1], {
    type: 'block',
    name: 'cards',
    variants: ['teaser-grid'],
    rows: [['<p>Aktie</p>', '<p>Kurs und Kennzahlen</p>'], ['<p>Berichte</p>', '<p>Quartalszahlen<br>2026</p>']],
  });
  assert.equal(first.content.length, 2);
  assert.deepEqual(second.content, [{ type: 'default', html: '<h2 id="kontakt">Kontakt</h2>\n<p>IR-Team</p>' }]);
});

test('GET /api/content/{path} reads the published page from the brand origin', async () => {
  const calls = withFetch(() => new Response(fixture('page-sample.html'), { headers: { 'content-type': 'text/html' } }));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content/dbg-de/investor-relations'), env);
  assert.equal(res.status, 200);
  assert.equal(calls[0].url, 'https://main--dbg-com--moved-permanently.aem.live/dbg-de/investor-relations');
  const body = await res.json();
  assert.equal(body.path, '/dbg-de/investor-relations');
  assert.equal(body.sections.length, 2);
  withFetch(() => new Response('nf', { status: 404 }));
  const nf = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content/nope'), env);
  assert.equal(nf.status, 404);
  const gated = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content/migration-status'), env);
  assert.equal(gated.status, 404);
  const refused = withFetch(() => new Response('bad', { status: 400 }));
  const slashes = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/content//migration-status'), env);
  assert.equal(slashes.status, 404);
  assert.equal(refused.length, 0);
});

test('GET /api/news.rss in English: English channel, language en, the English media page; valid RSS 2.0 either way', async () => {
  const { rssCheck } = await import('../tools/smoke/checks.mjs');
  withFetch((url) => (url.includes('/dbg-') ? new Response(fixture('dbg-press-de.html')) : new Response('x', { status: 404 })));
  const en = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press&lang=en&limit=2'), env)).text();
  assert.match(en, /<channel><title>Deutsche Börse press releases<\/title>/);
  assert.match(en, /<description>News of the Deutsche Börse Group showcase \(demo, not an official channel\)<\/description>/);
  assert.match(en, /<language>en<\/language>/);
  assert.match(en, /<link>https:\/\/deutsche-boerse\.goeslive\.today\/dbg-en\/media<\/link>/);
  assert.deepEqual(rssCheck(en).problems, []);
  const de = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press&lang=de&limit=2'), env)).text();
  assert.deepEqual(rssCheck(de).problems, []);
});

test('rssChannel: title, description, language and page of the feed in the page language', async () => {
  const { rssChannel } = await import('../tools/workers/dbg-edge/src/api/news.js');
  assert.deepEqual(rssChannel(['eurex-circulars', 'dbg-press', 'feeds'], 'de'), {
    title: 'Eurex-Rundschreiben, Pressemitteilungen der Deutsche Börse, Importe aus dem Demo-Feed',
    description: 'Meldungen des Showcase der Deutsche Börse Group (Demo, kein offizieller Kanal)',
    language: 'de-DE',
    path: '/dbg-de/media',
  });
  assert.deepEqual(rssChannel(['eurex-circulars', 'dbg-press', 'feeds'], 'en'), {
    title: 'Eurex circulars, Deutsche Börse press releases, Demo feed imports',
    description: 'News of the Deutsche Börse Group showcase (demo, not an official channel)',
    language: 'en',
    path: '/dbg-en/media',
  });
});
