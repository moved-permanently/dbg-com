/* order 207: the in-text pictures of the circular copies. The Edge Delivery preview fetched each
   www.eurex.com picture again at every preview and www refused some of those fetches (about:error
   on 4 newsflash copies, the same banner loaded on 36 others), so the plan keeps each picture
   itself (as its PDFs) and the copy points to our copy on the Eurex host. Pure parts; invented
   names. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  circularPicturePath, pictureType, circularPictures, withPictureCopies,
} from '../tools/workers/dbg-edge/src/import/circulars.js';

const BANNER = 'https://www.eurex.com/resource/blob/2566248/54ff5cfc07c13d6d525b928eeb9f3872/data/20210304_EUREX-Support_Neuer_Banner_M%C3%A4rz_2021.jpg';
const TABLE = 'https://www.eurex.com/resource/blob/5290646/390c9d28926deec2fbb3444bb66bbe5e/data/Table_EndofDay_E.png';
const OURS = 'https://eurex.goeslive.today/ex-en/find/circulars/files/2566248/20210304_EUREX-Support_Neuer_Banner_M-rz_2021.jpg';

test('circularPicturePath: files/<www id>/<name> under the list, the umlaut and other characters as one -, the extension lower case; raster pictures of www only', () => {
  assert.equal(circularPicturePath(BANNER, 'en'), '/ex-en/find/circulars/files/2566248/20210304_EUREX-Support_Neuer_Banner_M-rz_2021.jpg');
  assert.equal(circularPicturePath(TABLE, 'de'), '/ex-de/ressourcen/rundschreiben/files/5290646/Table_EndofDay_E.png');
  assert.equal(circularPicturePath('https://www.eurex.com/resource/blob/1/2/data/Bild 1.JPEG', 'en'), '/ex-en/find/circulars/files/1/Bild-1.jpeg');
  assert.equal(circularPicturePath('https://www.eurex.com/resource/blob/1/2/data/x.gif', 'en'), '/ex-en/find/circulars/files/1/x.gif');
  assert.equal(circularPicturePath('https://www.eurex.com/resource/blob/1/2/data/x.webp', 'en'), '/ex-en/find/circulars/files/1/x.webp');
  assert.equal(circularPicturePath('https://www.eurex.com/resource/blob/1/2/data/x.svg', 'en'), null, 'no SVG (it could carry script)');
  assert.equal(circularPicturePath('https://www.eurex.com/resource/blob/1/2/data/x.pdf', 'en'), null);
  assert.equal(circularPicturePath('https://www.eurex.com/ex-en/x.jpg', 'en'), null, 'no blob path');
  assert.equal(circularPicturePath('https://example.com/resource/blob/1/2/data/x.jpg', 'en'), null);
  assert.equal(circularPicturePath('not a url', 'en'), null);
  assert.equal(circularPicturePath('https://www.eurex.com/resource/blob/1/2/data/%E0%A4%A.jpg', 'en'), null);
});

test('pictureType: the content type from the bytes (JPEG, PNG, GIF, WebP), else null', () => {
  const b = (...x) => new Uint8Array(x);
  assert.equal(pictureType(b(0xff, 0xd8, 0xff, 0xe0, 0, 0)), 'image/jpeg');
  assert.equal(pictureType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)), 'image/png');
  assert.equal(pictureType(new TextEncoder().encode('GIF89a....')), 'image/gif');
  assert.equal(pictureType(new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')), 'image/webp');
  assert.equal(pictureType(new TextEncoder().encode('<html>blocked</html>')), null);
  assert.equal(pictureType(new Uint8Array(0)), null);
  assert.equal(pictureType(null), null);
});

const page = `<div><p>Visit now</p><p><img src="${BANNER}" alt=""></p><p>Text <img src="${TABLE}" alt="Table &quot;1&quot;" width="300"> and <img src="https://www.eurex.com/resource/blob/9/8/data/a&amp;b.png" alt="">.</p><img src="https://eurex.goeslive.today/ex-en/x.png" alt="ours"><img src="${BANNER}" alt=""></div>`;

test('circularPictures: the distinct www.eurex.com pictures of a page, &amp; read as &; our own pictures not', () => {
  assert.deepEqual(circularPictures(page), [BANNER, TABLE, 'https://www.eurex.com/resource/blob/9/8/data/a&b.png']);
  assert.deepEqual(circularPictures('<p>no pictures</p>'), []);
  assert.deepEqual(circularPictures(null), []);
});

test('withPictureCopies: a kept picture points to our copy (alt and the rest kept); one not kept is a link to www with its alt text, or left out when decorative (alt ""); nothing loads from www', () => {
  const kept = new Map([
    [BANNER, OURS],
    [TABLE, null],
    ['https://www.eurex.com/resource/blob/9/8/data/a&b.png', null],
  ]);
  const out = withPictureCopies(page, kept);
  assert.equal((out.match(new RegExp(OURS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, 2, 'both banners');
  assert.ok(out.includes(`<img src="${OURS}" alt="">`));
  assert.ok(out.includes(`<a href="${TABLE}">Table &quot;1&quot;</a>`), 'a content picture not kept: a link with its alt text');
  assert.ok(!out.includes('a&amp;b.png'), 'a decorative one not kept: left out');
  assert.ok(!/<img[^>]*src="https:\/\/www\.eurex\.com/.test(out), 'no picture from www');
  assert.ok(out.includes('<img src="https://eurex.goeslive.today/ex-en/x.png" alt="ours">'), 'other pictures as they are');
  assert.ok(!out.includes('<p></p>'), 'no empty paragraph where the banner was left out');
  assert.equal(withPictureCopies(page, new Map()), page, 'nothing decided: unchanged');
  assert.equal(withPictureCopies('<p><img src="x" alt=""></p>', null), '<p><img src="x" alt=""></p>');
  assert.equal(withPictureCopies(`<p>A</p><p><img src="${BANNER}" alt=""></p>`, new Map([[BANNER, null]])), '<p>A</p>');
});
