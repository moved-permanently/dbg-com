/* order 190: the IR announcements www's group sitemaps still list but no list on www shows any more
   (373 on 3 Dec 2026: 183 German, 190 English, about 2018-2021, all in the ad-hoc folder whatever
   their kind). Plan 9600 reads the two sitemap indexes and their files once, keeps the addresses
   and copies these items after the list items, at the same pace. Invented addresses. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSitemap, sitemapAnnouncements, sitemapTodo, goneStatus,
} from '../tools/workers/dbg-edge/src/import/announcements.js';
import { planRows } from '../tools/workers/dbg-edge/src/plans.js';

const W = 'https://www.deutsche-boerse.com';
const AD = '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen';
const AD_EN = '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements';

test('parseSitemap: an index gives its sitemap files, a urlset its addresses (entities decoded)', () => {
  const index = '<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>http://www.deutsche-boerse.com/service-sitemap-dbg-de-sitemap1.xml.gz</loc><lastmod>2026-12-02T22:20:28+01:00</lastmod></sitemap></sitemapindex>';
  assert.deepEqual(parseSitemap(index), { sitemaps: ['http://www.deutsche-boerse.com/service-sitemap-dbg-de-sitemap1.xml.gz'], urls: [] });
  const set = `<urlset><url><loc>${W}${AD}/Testdaten-AG-Ver-ffentlichung-4638592</loc></url><url><loc>${W}/dbg-de/x?a=1&amp;b=2</loc><lastmod>2026-01-01</lastmod></url></urlset>`;
  assert.deepEqual(parseSitemap(set).urls, [{ loc: `${W}${AD}/Testdaten-AG-Ver-ffentlichung-4638592`, lastmod: null }, { loc: `${W}/dbg-de/x?a=1&b=2`, lastmod: '2026-01-01' }]);
  assert.deepEqual(parseSitemap('not xml'), { sitemaps: [], urls: [] });
});

test('sitemapAnnouncements: the details under the six IR lists, as the copy\'s path, with source, language and www id; once each', () => {
  const urls = [
    { loc: `${W}${AD}/Testdaten-AG-Ver-ffentlichung-4638592` },
    { loc: `${W}${AD}/Testdaten-AG-Ver-ffentlichung-4638592` },
    { loc: `${W}${AD_EN}/Testdaten-SE-Notification-4872830` },
    { loc: `${W}${AD}` },
    { loc: `${W}/dbg-de/investor-relations/mitteilungen-und-services/eigengeschaefte-von-fuehrungskraeften` },
    { loc: `${W}/dbg-de/media/testdaten-1` },
  ];
  assert.deepEqual(sitemapAnnouncements(urls), [
    {
      url: `${W}${AD}/Testdaten-AG-Ver-ffentlichung-4638592`, path: `${AD}/testdaten-ag-ver-ffentlichung-4638592`, source: 'dbg-ad-hoc', lang: 'de', id: 4638592,
    },
    {
      url: `${W}${AD_EN}/Testdaten-SE-Notification-4872830`, path: `${AD_EN}/testdaten-se-notification-4872830`, source: 'dbg-ad-hoc', lang: 'en', id: 4872830,
    },
  ]);
});

test('sitemapTodo: not the list items, newest first by www id, at most perRun, the pilot cap counts every item ever taken; gone and failed items count apart', () => {
  const item = (id, lang = 'de') => ({ url: `${W}${lang === 'de' ? AD : AD_EN}/T-${id}`, path: `${lang === 'de' ? AD : AD_EN}/t-${id}`, source: 'dbg-ad-hoc', lang, id });
  const items = [item(10), item(30), item(20), item(40, 'en'), item(50)];
  const lists = new Set([`${AD}/t-50`]);
  const t = sitemapTodo(items, new Map(), lists, { perRun: 2 });
  assert.deepEqual(t.take.map((x) => x.id), [40, 30]);
  assert.deepEqual([t.total, t.copied, t.gone, t.left], [4, 0, 0, 4], 'the list item is not a sitemap item');
  const done = new Map([[`${AD}/t-30`, 'copied'], [`${AD}/t-20`, 'gone']]);
  const t2 = sitemapTodo(items, done, lists, { perRun: 25 });
  assert.deepEqual(t2.take.map((x) => x.id), [40, 10]);
  assert.deepEqual([t2.total, t2.copied, t2.gone, t2.left], [4, 1, 1, 2]);
  // the pilot: at most 3 ever, 2 used
  assert.deepEqual(sitemapTodo(items, done, lists, { perRun: 25, cap: 3 }).take.map((x) => x.id), [40]);
  assert.deepEqual(sitemapTodo(items, done, lists, { perRun: 25, cap: 2 }).take, []);
  assert.deepEqual(sitemapTodo(items, done, lists, { perRun: 0 }).take, [], 'no room left after the list items');
});

test('goneStatus: www\'s 404, 410 and redirects mean gone (never written); 200 and errors do not', () => {
  [404, 410, 301, 302, 307, 308].forEach((s) => assert.equal(goneStatus(s), true, String(s)));
  [200, 500, 502, 503, 403, 429].forEach((s) => assert.equal(goneStatus(s), false, String(s)));
});

test('planRows: the sitemap column of a connector row: empty is off, a number caps the sitemap copies (the pilot), all copies them all; anything else is an error', () => {
  const row = (sitemap) => planRows({
    data: [{
      plan: 'IR', number: '9600', connector: 'www-announcements', target: 'announcement-pages', source: 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services', every: '15m', active: 'yes', sitemap,
    }],
  })[0];
  assert.equal(row('').sitemap, undefined);
  assert.equal(row('25').sitemap, 25);
  assert.equal(row('all').sitemap, 'all');
  assert.equal(row('alle').sitemap, 'all');
  assert.match(row('maybe').error, /sitemap must be empty, a number or all/);
});
