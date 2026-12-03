/* order 190: a copy keeps the default share image (www's notices have none of their own; since the
   sign-up teaser, the first picture of the page, the teaser's, had become the copies' og:image and
   their image in the query index), and search shows an announcement under its own date (www's date
   line), not under the time it was copied (3 Dec 2026 for the whole backfill: the result's date,
   "newest first" and the date filter). Page version 4; the refresh brings the copies of version 3
   (the teaser's picture as their image) first, before the run's copies. Texts invented. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  announcementPage, withShareImage, announcementDate, toplineOf, refreshTodo, signupTeaser,
} from '../tools/workers/dbg-edge/src/import/announcements.js';
import { withAnnouncementDates } from '../tools/workers/dbg-edge/src/api/search-index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import {
  writeAnnouncements, ANNOUNCEMENT_VERSION, ANNOUNCEMENT_TEXT_VERSION,
} from '../tools/workers/dbg-edge/src/import/announcement-plan.js';
import worker from '../tools/workers/dbg-edge/src/index.js';

const AD = '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen';
const AD_EN = '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements';
const DETAIL = (date) => `<html><h1 class="dbg-page-title">Testdaten AG: Mitteilung</h1><div class="topline"><p class="date">${date}</p></div>
<div class="detailText"><p>Testdaten AG hat etwas mitgeteilt.</p></div></html>`;
const SHARE = '<div><div>Image</div><div>/default-meta-image.png</div></div>';

test('announcementDate: www\'s date line as an ISO date (DE dd.mm.yyyy, EN "Oct 15, 2026" or "15 October 2026"); null when there is none or it is no date', () => {
  assert.equal(announcementDate('Erschienen am: 17.09.2026'), '2026-09-17');
  assert.equal(announcementDate('Erschienen am: 1.2.2019'), '2019-02-01');
  assert.equal(announcementDate('Release date: Oct 15, 2026'), '2026-10-15');
  assert.equal(announcementDate('Release date: 5 March 2020'), '2020-03-05');
  assert.equal(announcementDate('Release date: Sept 3, 2019'), '2019-09-03');
  assert.equal(announcementDate('Erschienen am: 31.02.2026'), null);
  assert.equal(announcementDate('Testdaten'), null);
  assert.equal(announcementDate(''), null);
});

test('announcementPage (version 4): the metadata sets the default share image, and the page names its date', () => {
  const de = announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD}/Testdaten-AG-Mitteilung-5570386` }, html: DETAIL('Erschienen am: 17.09.2026') });
  assert.ok(de.html.includes(`<div class="metadata">${SHARE}`), 'the share image first in the metadata');
  assert.equal(de.published, '2026-09-17');
  const en = announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD_EN}/Testdaten-AG-Notice-5570388` }, html: DETAIL('Release date: Sep 17, 2026') });
  assert.equal(en.published, '2026-09-17');
  assert.equal(announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD}/T-1` }, html: DETAIL('') }).published, null);
});

test('withShareImage: a stored copy without the share image gets it as the metadata\'s first row; once; a document without metadata stays as it is. toplineOf: the stored copy\'s date line', () => {
  const page = announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD}/Testdaten-AG-Mitteilung-5570386` }, html: DETAIL('Erschienen am: 17.09.2026'), now: new Date('2026-12-03T08:00:00Z') }).html;
  const old = page.replace(SHARE, '');
  assert.notEqual(old, page);
  assert.equal(withShareImage(old), page);
  assert.equal(withShareImage(page), page, 'once');
  assert.equal(withShareImage('<main><p>x</p></main>'), '<main><p>x</p></main>');
  assert.equal(toplineOf(page), 'Erschienen am: 17.09.2026');
  assert.equal(toplineOf('<main><p>x</p></main>'), null);
});

test('refreshTodo: the copies of the newest older version first (version 3: the teaser\'s picture as their image), then version 2, each sitemap first and newest first by www id', () => {
  const r = (id, version, origin = 'list') => ({
    path: `${AD}/t-${id}`, lang: 'de', state: 'copied', version, origin, refreshed: null,
  });
  const t = refreshTodo([r(90, 2, 'sitemap'), r(10, 3), r(20, 3, 'sitemap'), r(80, 2)], { from: 2, to: 4, perRun: 10 });
  assert.deepEqual(t.take.map((x) => x.path.split('-').pop()), ['20', '10', '90', '80']);
  // a copy refreshed at version 3 counts again until it is at 4
  const again = refreshTodo([{ ...r(5, 3, 'sitemap'), refreshed: '2026-12-03T20:28:00Z' }], { from: 2, to: 4, perRun: 10 });
  assert.deepEqual([again.take.length, again.total, again.refreshed, again.left], [1, 1, 0, 1]);
});

test('withAnnouncementDates: an announcement copy of the group sorts and shows under its own date (noon UTC of it); other rows, and those without a date, as they are', () => {
  const rows = [
    { brand: 'dbg', path: `${AD}/t-1`, lastModified: 1764720000 },
    { brand: 'dbg', path: `${AD}/t-2`, lastModified: 1764720000 },
    { brand: 'dbg', path: '/dbg-de/media/x', lastModified: 1764720000 },
    { brand: 'eurex', path: `${AD}/t-1`, lastModified: 1764720000 },
  ];
  const out = withAnnouncementDates(rows, new Map([[`${AD}/t-1`, '2019-02-01']]));
  assert.deepEqual(out.map((r) => r.lastModified), [Date.parse('2019-02-01T12:00:00Z') / 1000, 1764720000, 1764720000, 1764720000]);
  assert.equal(withAnnouncementDates(rows, new Map()), rows);
});

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => st(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), sql: db };
}

test('the plan (version 4): a new copy has the share image and its date; the copies of version 3 are refreshed first, before the run\'s copies; every copy gets its date from its stored copy without www', async () => {
  assert.deepEqual([ANNOUNCEMENT_VERSION, ANNOUNCEMENT_TEXT_VERSION], [4, 2]);
  const env = { IMPORTS: d1(), ADMIN_API_KEY: 'k' };
  let now = 0;
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    now += 300;
    const u = new URL(url);
    if (u.host === 'www.deutsche-boerse.com') return new Response(DETAIL('Erschienen am: 01.11.2026'));
    if (u.host === 'main--dbg-com--moved-permanently.aem.page') return new Response('', { status: 404 });
    return new Response('{}');
  };
  const w = { fetcher, clock: () => now, sleep: async (ms) => { now += ms; } };
  const item = (n, date) => ({
    source: 'dbg-ad-hoc', lang: 'de', url: `https://www.deutsche-boerse.com${AD}/Testdaten-${n}`, title: `T ${n}`, date,
  });
  const path = (n) => `${AD}/testdaten-${n}`;
  const doc = (n) => env.IMPORTS.sql.prepare('SELECT html FROM docs WHERE path = ?').get(path(n)).html;
  const plan = { plan: 'IR', number: 9600, refresh: 'all' };
  // two copies; then one made a version-3 copy (teaser, no share image) and one a version-2 copy
  await writeAnnouncements(env, {
    rows: [item(1, '2026-11-02'), item(2, '2026-11-01')], plan: { plan: 'IR', number: 9600 }, step: () => {}, ...w,
  });
  assert.ok(doc(1).includes(`<div class="metadata">${SHARE}`));
  env.IMPORTS.sql.prepare('UPDATE docs SET html = ? WHERE path = ?').run(doc(1).replace(SHARE, ''), path(1));
  env.IMPORTS.sql.prepare('UPDATE docs SET html = ? WHERE path = ?').run(doc(2).replace(SHARE, '').replace(`<div>${signupTeaser('de')}</div>\n`, ''), path(2));
  env.IMPORTS.sql.prepare('UPDATE announcement_pages SET version = 3, published = NULL WHERE path = ?').run(path(1));
  env.IMPORTS.sql.prepare('UPDATE announcement_pages SET version = 2, published = NULL WHERE path = ?').run(path(2));
  calls.length = 0;
  const r = await writeAnnouncements(env, {
    rows: [item(3, '2026-11-03'), item(1, '2026-11-02'), item(2, '2026-11-01')], plan, step: () => {}, ...w,
  });
  const order = calls.filter((c) => /admin\.hlx\.page\/preview|www\.deutsche-boerse\.com/.test(c))
    .map((c) => c.replace(/^.*\/preview\/moved-permanently\/dbg-com\/main/, 'preview ').replace(/^https:\/\/www\.deutsche-boerse\.com.*-(\d+)$/, 'www $1'));
  assert.deepEqual(order, [`preview ${path(1)}`, 'www 3', `preview ${path(3)}`, `preview ${path(2)}`], 'the version-3 copy first, then the run\'s copy, then the version-2 copy');
  [1, 2, 3].forEach((n) => assert.equal((doc(n).match(/<div>Image<\/div>/g) || []).length, 1, `copy ${n}: the share image once`));
  assert.equal((doc(2).match(/class="teaser"/g) || []).length, 1);
  const rows = env.IMPORTS.sql.prepare('SELECT path, version, published FROM announcement_pages ORDER BY path').all();
  assert.deepEqual(rows.map((x) => [x.version, x.published]), [[4, '2026-11-01'], [4, '2026-11-01'], [4, '2026-11-01']], 'every copy at version 4 with its date');
  assert.deepEqual([r.summary.refresh.refreshed, r.summary.refresh.left], [2, 0]);
});

test('GET /api/search-index.json: an announcement copy of the group under its own date from the plan\'s table', async () => {
  const IMPORTS = d1();
  // the plan's table, as its first run makes it
  await writeAnnouncements({ IMPORTS }, {
    rows: [], plan: { plan: 'IR', number: 9600 }, step: () => {}, fetcher: async () => new Response('{}'), clock: () => 0, sleep: async () => {},
  });
  IMPORTS.sql.prepare("INSERT INTO announcement_pages (path, url, source, lang, state, tries, at, version, published) VALUES (?, 'u', 'dbg-ad-hoc', 'de', 'copied', 0, 'x', 4, '2019-02-01')").run(`${AD}/t-1`);
  globalThis.fetch = async (req) => {
    const url = new URL(typeof req === 'string' ? req : req.url);
    if (url.pathname === '/query-index.json') {
      return Response.json({ data: url.host.includes('dbg-com') ? [{ path: `${AD}/t-1`, title: 'T', lastModified: '1764720000' }, { path: '/dbg-de/media/x', title: 'X', lastModified: '1764720000' }] : [] });
    }
    return new Response('', { status: 404 });
  };
  const env = { ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live', IMPORTS };
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/search-index.json'), env, { waitUntil: () => {} });
  const body = await res.json();
  const items = body.items || body.body?.items;
  assert.deepEqual(items.filter((i) => i.brand === 'dbg').map((i) => [i.path.split('/').pop(), i.lastModified]), [['t-1', Date.parse('2019-02-01T12:00:00Z') / 1000], ['x', 1764720000]]);
});

test('announcementDate: www\'s German date line "Datum: 14. Nov.. 2023 10:45" with German month names (Jan., März, Mai, Juni, Juli, Okt., Dez.)', () => {
  assert.equal(announcementDate('Datum: 14. Nov.. 2023 10:45'), '2023-11-14');
  assert.equal(announcementDate('Datum: 3. März. 2021 09:00'), '2021-03-03');
  assert.equal(announcementDate('Datum: 1. Juli. 2020 18:30'), '2020-07-01');
  assert.equal(announcementDate('Datum: 22. Mai. 2019 08:00'), '2019-05-22');
  assert.equal(announcementDate('Datum: 30. Juni 2022'), '2022-06-30');
  assert.equal(announcementDate('Datum: 5. Okt.. 2018 12:00'), '2018-10-05');
  assert.equal(announcementDate('Datum: 31. Dez.. 2024 23:59'), '2024-12-31');
  assert.equal(announcementDate('Datum: 9. Jan.. 2025 07:00'), '2025-01-09');
  assert.equal(announcementDate('Datum: 30. Feb.. 2025 07:00'), null);
});

test('the plan: a stored copy without a date it can read is marked (published empty) and not read again; search keeps its time', async () => {
  const env = { IMPORTS: d1(), ADMIN_API_KEY: 'k' };
  const w = {
    fetcher: async (url) => (new URL(url).host === 'main--dbg-com--moved-permanently.aem.page' ? new Response('', { status: 404 }) : new Response(DETAIL('Testdaten ohne Datum'))),
    clock: () => 0,
    sleep: async () => {},
  };
  const item = { source: 'dbg-ad-hoc', lang: 'de', url: `https://www.deutsche-boerse.com${AD}/Testdaten-7`, title: 'T', date: '2026-11-01' };
  await writeAnnouncements(env, { rows: [item], plan: { plan: 'IR', number: 9600 }, step: () => {}, ...w });
  const row = () => env.IMPORTS.sql.prepare('SELECT published FROM announcement_pages').get();
  assert.equal(row().published, '', 'marked: no date');
  assert.deepEqual(withAnnouncementDates([{ brand: 'dbg', path: `${AD}/testdaten-7`, lastModified: 5 }], new Map([[`${AD}/testdaten-7`, '']]))[0].lastModified, 5);
});
