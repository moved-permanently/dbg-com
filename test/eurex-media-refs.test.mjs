import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eurexMediaRefs } from '../tools/importer/lib/eurex-media-refs.js';

const DA = 'https://content.da.live/moved-permanently/dbg-eurex';

// order 183: the DA media check (tools/importer/dev/da-missing-media.mjs) sees only the group's
// /media-da/ paths, so on Eurex documents it found nothing; Eurex documents reference their
// pictures and files as content.da.live addresses of the dbg-eurex site
test('eurexMediaRefs: every dbg-eurex content.da.live address in src, srcset or href, as its DA path', () => {
  const html = `<p><img src="${DA}/ex-en/media/b.png?width=750" alt=""></p>
    <picture><source srcset="${DA}/ex-de/media/a.jpg 1x, ${DA}/ex-de/media/a2.jpg 2x"><img src="${DA}/ex-en/media/b.png"></picture>
    <a href="${DA}/ex-en/media/sheet.pdf#page=2">PDF</a>`;
  assert.deepEqual(eurexMediaRefs(html), ['/ex-de/media/a.jpg', '/ex-de/media/a2.jpg', '/ex-en/media/b.png', '/ex-en/media/sheet.pdf']);
});

test('eurexMediaRefs: other sites, www pictures and plain links are not Eurex media', () => {
  const html = `<img src="https://content.da.live/moved-permanently/dbg-com/media/x.png">
    <img src="https://www.eurex.com/resource/blob/1/2/data/x.png"><a href="/ex-en/markets">Markets</a>
    <img src="/media-da/media/static/y.jpg">`;
  assert.deepEqual(eurexMediaRefs(html), []);
  assert.deepEqual(eurexMediaRefs(null), []);
  assert.deepEqual(eurexMediaRefs(''), []);
});

test('eurexMediaRefs: an escaped ampersand in the query is dropped with the query', () => {
  assert.deepEqual(eurexMediaRefs(`<img src="${DA}/ex-en/media/c.png?width=750&amp;format=png">`), ['/ex-en/media/c.png']);
});
