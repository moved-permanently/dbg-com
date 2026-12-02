/* order 147: German Eurex circulars for German pages (www.eurex.com/ex-de/ressourcen/rundschreiben shows German titles); the Eurex news stay English (www's German news list shows English titles) */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseNews, newsSourceUrl } from '../tools/workers/dbg-edge/src/api/news.js';
import { isoDate } from '../tools/workers/dbg-edge/src/api/text.js';

const DE = readFileSync(new URL('./fixtures/eurex-circulars-de.html', import.meta.url), 'utf8');
const EN = readFileSync(new URL('./fixtures/eurex-circulars.html', import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('isoDate: German dates as www.eurex.com writes them ("01. Dez. 2026", "1. März 2026"), the others as before', () => {
  assert.equal(isoDate('01. Dez. 2026'), '2026-12-01');
  assert.equal(isoDate('1. März 2026'), '2026-03-01');
  assert.equal(isoDate('05. Mai 2026'), '2026-05-05');
  assert.equal(isoDate('14. Okt. 2026'), '2026-10-14');
  assert.equal(isoDate('3. Juni 2026'), '2026-06-03');
  assert.equal(isoDate('Dec 01, 2026'), '2026-12-01');
  assert.equal(isoDate('30.11.2026'), '2026-11-30');
  assert.equal(isoDate('01. Xyz. 2026'), null);
});

test('parseNews (German circulars): German titles, their dates, the German detail pages', () => {
  const items = parseNews('eurex-circulars', DE);
  assert.equal(items.length, 10);
  assert.deepEqual([items[0].date, items[0].url], ['2026-12-01', 'https://www.eurex.com/ex-de/ressourcen/rundschreiben/circular-5799388']);
  assert.match(items[0].title, /^083\/2026: Dividendenderivate: Einführung/);
  assert.ok(items.every((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.date)), 'every item dated');
});

test('newsSourceUrl: the circulars in the page language; the Eurex news stay the English list', () => {
  assert.equal(newsSourceUrl('eurex-circulars', 'de'), 'https://www.eurex.com/ex-de/ressourcen/rundschreiben');
  assert.equal(newsSourceUrl('eurex-circulars', 'en'), 'https://www.eurex.com/ex-en/find/circulars');
  assert.equal(newsSourceUrl('eurex-news', 'de'), 'https://www.eurex.com/ex-en/find/news-center/news');
});

test('GET /api/news?source=eurex-circulars&lang=de reads the German list, lang=en the English one', async () => {
  const asked = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    asked.push(url);
    if (url.includes('/ex-de/ressourcen/rundschreiben')) return new Response(DE, { headers: { 'content-type': 'text/html' } });
    if (url.includes('/ex-en/find/circulars')) return new Response(EN, { headers: { 'content-type': 'text/html' } });
    return Response.json({ data: [] });
  };
  const get = async (lang) => (await (await worker.fetch(new Request(`https://eurex.goeslive.today/api/news?source=eurex-circulars&lang=${lang}&limit=5`), { ORIGINS }, { waitUntil: () => {} })).json());
  const de = await get('de');
  assert.equal(de.items.length, 5);
  assert.match(de.items[0].title, /Dividendenderivate/);
  assert.equal(de.items[0].date, '2026-12-01');
  assert.ok(asked.some((u) => u.startsWith('https://www.eurex.com/ex-de/ressourcen/rundschreiben')));
  const en = await get('en');
  assert.doesNotMatch(en.items[0].title, /Dividendenderivate/);
});
