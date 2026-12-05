/* order 207: the circulars plan keeps the in-text pictures of its copies (as the PDFs): each
   distinct picture read once from www.eurex.com at the plan's pace (a browser's agent, 2.5 s
   apart), kept in D1 files and served on the Eurex host, the copy pointing to our copy; a copy of
   page version 2 is brought to version 3 from its stored page and published again (one without
   pictures only gets the new version); a 403 or 429 for a picture stops the run, its circular
   waits for the next; a picture www does not answer three times is given up (a decorative one
   left out, another a link). D1 on node:sqlite, fetches recorded, the clock and the waits fake.
   Texts invented. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import {
  writeCirculars, circularStatus, CIRCULAR_GAP_MS, CIRCULAR_VERSION,
} from '../tools/workers/dbg-edge/src/import/circular-plan.js';
import { servedFile } from '../tools/workers/dbg-edge/src/import/suspension-store.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), sql: db };
}

const EN = 'https://www.eurex.com/ex-en/find/circulars';
const DE = 'https://www.eurex.com/ex-de/ressourcen/rundschreiben';
const BANNER = 'https://www.eurex.com/resource/blob/2566248/54ff5cfc/data/20210304_EUREX-Support_Neuer_Banner_M%C3%A4rz_2021.jpg';
const TABLE = 'https://www.eurex.com/resource/blob/5290646/390c9d28/data/Table_EndofDay_E.png';
const OUR_BANNER = 'https://eurex.goeslive.today/ex-en/find/circulars/files/2566248/20210304_EUREX-Support_Neuer_Banner_M-rz_2021.jpg';
const OUR_TABLE = 'https://eurex.goeslive.today/ex-en/find/circulars/files/5290646/Table_EndofDay_E.png';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5, 6]);

const row = (n, lang = 'en') => ({
  url: `${lang === 'en' ? EN : DE}/circular-${n}`, lang, title: `0${n}0/2026: Testdaten ${n}`, date: `2026-11-${String(28 - n).padStart(2, '0')}`,
});
const path = (n, lang = 'en') => (lang === 'en' ? `/ex-en/find/circulars/circular-${n}` : `/ex-de/ressourcen/rundschreiben/circular-${n}`);
// circular 1: the banner (relative, as www writes it) and a table picture; 2 (German): the banner; 3: none
const pictures = {
  1: `<p>Visit now</p><p><img alt="" src="/resource/blob/2566248/54ff5cfc/data/20210304_EUREX-Support_Neuer_Banner_M%C3%A4rz_2021.jpg"/></p><p><img alt="Table 1" src="${TABLE}"></p>`,
  2: `<p><img alt="" src="${BANNER}"></p>`,
  3: '',
};
const detail = (n) => `<html><div class="topline"><div class="dbx-tagline-date__topline"> <span id="">Nov 2${n}, 2026</span><p class="dbx-tagline-date__items"> Eurex </p></div></div>
<div class="dbx-article-header"><h1 class="dbx-heading dbx-article-header__heading">Testdaten ${n}</h1><div class="dbx-article-header__teaser-text"> Eurex Circular 0${n}0/26 Testdaten ${n} </div></div>
<div class="dbx-container dbx-richtext"><div><p>Testdaten AG hat etwas eingeführt.</p>${pictures[n] || ''}</div></div></html>`;

function world({ picture = () => 200 } = {}) {
  let now = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    calls.push({ url, at: now, ua: headers.get('user-agent') });
    now += 300;
    const u = new URL(url);
    if (u.host === 'www.eurex.com' && u.pathname.startsWith('/resource/blob/')) {
      const status = picture(url);
      if (status !== 200) return new Response('no', { status });
      return new Response(url.endsWith('.png') ? PNG : JPEG, { headers: { 'content-type': 'image/whatever' } });
    }
    if (u.host === 'www.eurex.com') return new Response(detail(Number(u.pathname.split('-').pop())));
    if (u.host === 'main--dbg-eurex--moved-permanently.aem.page') return new Response('', { status: 404 });
    return new Response('{}', { status: 200 });
  };
  return {
    calls, fetcher, clock: () => now, sleep: async (ms) => { now += ms; },
  };
}
const env = () => ({
  IMPORTS: d1(), ADMIN_API_KEY: 'com-key', ADMIN_API_KEY_EUREX: 'eurex-key', OVERLAY_TOKEN: 'overlay-token',
});
const plan = { plan: 'Eurex circulars', number: 9610 };
const run = (e, w, rows) => writeCirculars(e, {
  rows, plan, step: () => {}, fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
});
const doc = (e, p) => e.IMPORTS.sql.prepare('SELECT html FROM docs WHERE path = ?').get(p)?.html;
const pictureReads = (w) => w.calls.filter((c) => c.url.includes('/resource/blob/'));

test('new copies: each distinct picture read once at the plan\'s pace with a browser\'s agent, kept in files, served on the Eurex host; the copies point to our copies, none to www', async () => {
  assert.equal(CIRCULAR_VERSION, 3);
  const e = env();
  const w = world();
  const r = await run(e, w, [row(1), row(2, 'de'), row(3)]);
  assert.equal(r.ok, true);
  assert.deepEqual(pictureReads(w).map((c) => c.url), [BANNER, TABLE], 'the banner once for both copies');
  assert.ok(pictureReads(w).every((c) => /Mozilla/.test(c.ua)));
  const www = w.calls.filter((c) => c.url.startsWith('https://www.eurex.com'));
  www.slice(1).forEach((c, i) => assert.ok(c.at - www[i].at >= CIRCULAR_GAP_MS, `www read ${i + 1} at least 2.5 s after the one before`));
  assert.ok(doc(e, path(1)).includes(`<img src="${OUR_BANNER}" alt="">`));
  assert.ok(doc(e, path(1)).includes(`<img src="${OUR_TABLE}" alt="Table 1">`));
  assert.ok(doc(e, path(2, 'de')).includes(`<img src="${OUR_BANNER}" alt="">`), 'the German copy uses the same kept picture');
  [path(1), path(2, 'de'), path(3)].forEach((p) => assert.ok(!/<img[^>]*src="https:\/\/www\.eurex\.com/.test(doc(e, p)), p));
  const served = await servedFile('/ex-en/find/circulars/files/2566248/20210304_EUREX-Support_Neuer_Banner_M-rz_2021.jpg', e);
  assert.equal(served.headers.get('content-type'), 'image/jpeg', 'the type from the bytes, not from www\'s header');
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), JPEG);
  assert.equal((await servedFile('/ex-en/find/circulars/files/5290646/Table_EndofDay_E.png', e)).headers.get('content-type'), 'image/png');
  assert.deepEqual(r.summary.pictures, {
    total: 2, copied: 2, failed: 0, left: 0, large: 0, bytes: JPEG.length + PNG.length,
  });
  assert.deepEqual((await circularStatus(e)).pictures, r.summary.pictures);
  assert.equal(r.summary.pdfs.total, 0, 'pictures are not counted as PDFs');
});

test('a copy of page version 2 (www\'s pictures) is brought to version 3 from its stored page and published again; the picture read once; one without pictures gets the version only; the next run does nothing', async () => {
  const e = env();
  await run(e, world(), [row(1), row(3)]);
  // the copies of 4 Dec: version 2, the picture of www in the page
  e.IMPORTS.sql.prepare('UPDATE docs SET html = ? WHERE path = ?').run(doc(e, path(1)).split(OUR_BANNER).join(BANNER).split(OUR_TABLE).join(TABLE), path(1));
  e.IMPORTS.sql.exec('UPDATE circular_pages SET version = 2');
  e.IMPORTS.sql.exec('DELETE FROM circular_pictures');
  e.IMPORTS.sql.exec("DELETE FROM files WHERE path LIKE '%/files/%'");
  const w = world();
  const r = await run(e, w, [row(1), row(3)]);
  assert.deepEqual(pictureReads(w).map((c) => c.url), [BANNER, TABLE]);
  assert.equal(w.calls.filter((c) => c.url.startsWith('https://www.eurex.com') && !c.url.includes('/resource/blob/')).length, 0, 'no circular read again');
  assert.deepEqual(w.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/live')).map((c) => c.url.split('/main').pop()), [path(1)], 'only the copy with pictures published again');
  assert.ok(doc(e, path(1)).includes(`<img src="${OUR_BANNER}" alt="">`));
  assert.deepEqual(e.IMPORTS.sql.prepare('SELECT version FROM circular_pages ORDER BY path').all().map((x) => x.version), [3, 3]);
  assert.equal(r.summary.refreshed, 1);
  assert.equal(r.summary.copied, 2);
  const w2 = world();
  await run(e, w2, [row(1), row(3)]);
  assert.equal(w2.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/') || c.url.startsWith('https://www.eurex.com')).length, 0);
});

test('a 429 for a picture stops the run: its circular is neither published nor failed, it is copied at the next run; a picture www does not answer three times is given up (decorative: left out, else a link)', async () => {
  const e = env();
  const w = world({ picture: (u) => (u === BANNER ? 429 : 200) });
  const r = await run(e, w, [row(1), row(3)]);
  assert.equal(r.ok, false);
  assert.match(r.error, /429/);
  assert.equal(doc(e, path(1)), undefined, 'not published');
  assert.equal(e.IMPORTS.sql.prepare('SELECT state FROM circular_pages WHERE path = ?').get(path(1)), undefined, 'not failed');
  assert.equal(r.summary.left, 2);
  // then www answers 404 for the table picture, three runs in a row
  for (let i = 1; i <= 3; i += 1) {
    const wi = world({ picture: (u) => (u === TABLE ? 404 : 200) });
    // eslint-disable-next-line no-await-in-loop
    const ri = await run(e, wi, [row(1), row(3)]);
    const state = e.IMPORTS.sql.prepare('SELECT state FROM circular_pages WHERE path = ?').get(path(1)).state;
    assert.equal(state, i < 3 ? 'failed' : 'copied', `run ${i}`);
    if (i === 3) assert.equal(ri.summary.pictures.failed, 1);
  }
  assert.ok(doc(e, path(1)).includes(`<a href="${TABLE}">Table 1</a>`), 'given up: a link with its alt text, no picture from www');
  assert.ok(doc(e, path(1)).includes(`<img src="${OUR_BANNER}" alt="">`));
  assert.ok(!/<img[^>]*src="https:\/\/www\.eurex\.com/.test(doc(e, path(1))));
});
