/* order 167: the announcement plan's writing (target announcement-pages): which www details a run
   reads (one at a time, at least 2.5 s apart, a browser's user agent), a page that already exists
   under the path is skipped and counted, a 403 or 429 from www stops the run and says so, a later
   run reads only what is new, the pilot's limit per list. D1 on node:sqlite, fetches recorded,
   the clock and the waits are fake. Texts invented ("Testdaten"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import {
  writeAnnouncements, announcementStatus, releaseAnnouncement, ANNOUNCEMENT_GAP_MS, ANNOUNCEMENT_VERSION,
  ANNOUNCEMENT_TEXT_VERSION,
} from '../tools/workers/dbg-edge/src/import/announcement-plan.js';
import { signupTeaser } from '../tools/workers/dbg-edge/src/import/announcements.js';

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

const LIST = 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen';
const LIST_EN = 'https://www.deutsche-boerse.com/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings';
const row = (n, list = LIST, lang = 'de') => ({
  source: 'dbg-voting-rights', lang, url: `${list}/Testdaten-${n}`, title: `Testdaten ${n}`, date: `2026-11-${String(28 - n).padStart(2, '0')}`,
});
const detail = (n) => `<html><h1 class="dbg-page-title">Testdaten ${n}</h1><div class="topline"><p class="date">Erschienen am: 01.11.2026</p></div>
<div class="detailText"><p>Testdaten AG hat die Stimmrechte mitgeteilt.</p></div></html>`;

/** a fetcher on a fake clock: www answers the detail (or `www(n)`), aem.page `existing` paths 200, admin 200 */
function world({ www = () => 200, existing = [] } = {}) {
  let now = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    calls.push({
      url, method: init.method || 'GET', at: now, ua: headers.get('user-agent'),
    });
    now += 300;
    const u = new URL(url);
    if (u.host === 'www.deutsche-boerse.com') {
      const n = Number(u.pathname.split('-').pop());
      const status = www(n);
      return new Response(status === 200 ? detail(n) : 'no', { status });
    }
    if (u.host === 'main--dbg-com--moved-permanently.aem.page') {
      return new Response('', { status: existing.includes(u.pathname) ? 200 : 404 });
    }
    return new Response('{}', { status: 200 });
  };
  return {
    calls,
    fetcher,
    clock: () => now,
    sleep: async (ms) => { now += ms; },
  };
}

const env = () => ({ IMPORTS: d1(), ADMIN_API_KEY: 'admin-key', OVERLAY_TOKEN: 'overlay-token' });
const step = () => { const s = () => {}; s.list = []; return s; };
const plan = (extra = {}) => ({ plan: 'IR announcements', number: 9600, ...extra });
const path = (n) => `/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-${n}`;

test('writeAnnouncements: each detail read once with a browser\'s user agent, at least 2.5 s apart; an existing page skipped and counted; the copies stored, previewed and published', async () => {
  const e = env();
  const w = world({ existing: [path(2)] });
  const r = await writeAnnouncements(e, {
    rows: [row(1), row(2), row(3)], plan: plan(), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(r.ok, true);
  assert.deepEqual([r.summary.copied, r.summary.exists, r.summary.total, r.summary.left], [2, 1, 3, 0]);
  const www = w.calls.filter((c) => c.url.startsWith('https://www.'));
  assert.deepEqual(www.map((c) => c.url.split('-').pop()), ['1', '3'], 'the existing page is not read from www');
  assert.ok(www.every((c) => /Mozilla\/5\.0/.test(c.ua)));
  www.slice(1).forEach((c, i) => assert.ok(c.at - www[i].at >= ANNOUNCEMENT_GAP_MS, `gap ${c.at - www[i].at}`));
  assert.equal(ANNOUNCEMENT_GAP_MS, 2500);
  const admin = w.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/'));
  assert.deepEqual(admin.map((c) => c.url.replace('https://admin.hlx.page/', '').replace('/moved-permanently/dbg-com/main', '')), [
    `preview${path(1)}`, `live${path(1)}`, `preview${path(3)}`, `live${path(3)}`,
  ]);
  const docs = e.IMPORTS.sql.prepare('SELECT path, feed FROM docs ORDER BY path').all().map((d) => ({ ...d }));
  assert.deepEqual(docs, [{ path: path(1), feed: 'announcement' }, { path: path(3), feed: 'announcement' }]);
  // a later run reads nothing that is done
  const again = world();
  const r2 = await writeAnnouncements(e, {
    rows: [row(1), row(2), row(3)], plan: plan(), step: step(), fetcher: again.fetcher, sleep: again.sleep, clock: again.clock,
  });
  assert.equal(again.calls.filter((c) => !c.url.includes('.aem.page/import')).length, 0);
  assert.deepEqual([r2.summary.copied, r2.summary.exists, r2.summary.left], [2, 1, 0]);
});

test('writeAnnouncements: a 403 or 429 from www stops the run and says so; what was copied stays, the rest is left for the next run', async () => {
  const e = env();
  const w = world({ www: (n) => (n === 2 ? 429 : 200) });
  const r = await writeAnnouncements(e, {
    rows: [row(1), row(2), row(3)], plan: plan(), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /www\.deutsche-boerse\.com answered 429/);
  assert.match(r.error, /stopped/);
  assert.equal(w.calls.filter((c) => c.url.startsWith('https://www.')).length, 2, 'nothing read after the refusal');
  assert.deepEqual([r.summary.copied, r.summary.left], [1, 2]);
  // /api/status says so (the readiness line)
  const s = await announcementStatus(e);
  assert.deepEqual([s.ok, s.copied, s.total, s.left], [false, 1, 3, 2]);
  assert.match(s.stopped, /answered 429/);
});

test('writeAnnouncements: a detail www does not have (404) is counted as failed and the run goes on', async () => {
  const e = env();
  const w = world({ www: (n) => (n === 1 ? 404 : 200) });
  const r = await writeAnnouncements(e, {
    rows: [row(1), row(2)], plan: plan(), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(r.ok, true);
  assert.deepEqual([r.summary.copied, r.summary.failed], [1, 1]);
});

test('writeAnnouncements: the pilot (limit per list) copies at most that many of each list, also over several runs; perRun caps one run', async () => {
  const e = env();
  const rows = [row(1), row(2), row(3), row(1, LIST_EN, 'en'), row(2, LIST_EN, 'en'), row(3, LIST_EN, 'en')];
  const w = world();
  const r = await writeAnnouncements(e, {
    rows, plan: plan({ limit: 2, perRun: 3 }), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(r.summary.copied, 3);
  const w2 = world();
  const r2 = await writeAnnouncements(e, {
    rows, plan: plan({ limit: 2, perRun: 3 }), step: step(), fetcher: w2.fetcher, sleep: w2.sleep, clock: w2.clock,
  });
  assert.equal(r2.summary.copied, 4, 'two of each list, not more');
  assert.equal(w2.calls.filter((c) => c.url.startsWith('https://www.')).length, 1);
});

test('writeAnnouncements: a page copied by an older version of the text (below ANNOUNCEMENT_TEXT_VERSION) is copied again; a page of the site (exists) never', async () => {
  const e = env();
  await writeAnnouncements(e, {
    rows: [row(1)], plan: plan(), step: step(), ...world(),
  });
  const w0 = world({ existing: [path(2)] });
  await writeAnnouncements(e, {
    rows: [row(1), row(2)], plan: plan(), step: step(), fetcher: w0.fetcher, sleep: w0.sleep, clock: w0.clock,
  });
  e.IMPORTS.sql.prepare('UPDATE announcement_pages SET version = ? WHERE path = ?').run(ANNOUNCEMENT_TEXT_VERSION - 1, path(1));
  e.IMPORTS.sql.prepare('UPDATE announcement_pages SET version = ? WHERE path = ?').run(ANNOUNCEMENT_TEXT_VERSION - 1, path(2));
  const w = world({ existing: [path(1), path(2)] });
  const r = await writeAnnouncements(e, {
    rows: [row(1), row(2)], plan: plan(), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.deepEqual(w.calls.filter((c) => c.url.startsWith('https://www.')).map((c) => c.url.split('-').pop()), ['1'], 'our own page again, not the site\'s');
  assert.deepEqual([r.summary.copied, r.summary.exists, r.summary.added], [1, 1, 1]);
  const v = e.IMPORTS.sql.prepare('SELECT version FROM announcement_pages WHERE path = ?').get(path(1));
  assert.equal(v.version, ANNOUNCEMENT_VERSION);
});

test('the connector www-announcements: a list page www does not answer fails the run, and /api/status says why (no URLs, no hostnames); a 429 says stopped', async () => {
  const { CONNECTORS } = await import('../tools/workers/dbg-edge/src/import/connectors.js');
  const e = env();
  const failing = (status) => async () => new Response('no', { status });
  await assert.rejects(CONNECTORS['www-announcements'].read(null, plan(), { env: e, fetcher: failing(503) }), /answered 503/);
  const s = await announcementStatus(e);
  assert.equal(s.ok, false);
  assert.match(s.error, /a list page of www answered 503/);
  assert.doesNotMatch(JSON.stringify(s), /https?:|deutsche-boerse\.com/);
  await assert.rejects(CONNECTORS['www-announcements'].read(null, plan(), { env: e, fetcher: failing(429) }), /answered 429/);
  const r = await announcementStatus(e);
  assert.match(r.stopped, /www answered 429/);
  assert.doesNotMatch(JSON.stringify(r), /https?:|deutsche-boerse\.com/);
});

test('readAnnouncementLists: each list read whole on a slow location (3 s a page): the plan has the background budget, not the visitor\'s 6 s (the first backfill run saw 964 of 999)', async () => {
  const { readAnnouncementLists, ANNOUNCEMENT_LIST_BUDGET_MS } = await import('../tools/workers/dbg-edge/src/import/announcement-plan.js');
  const NOW = Date.parse('2026-12-03T05:00:00Z');
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const days = (n, from = 0) => Array.from({ length: n }, (_, i) => new Date(NOW - (from + i * 9) * 86400000));
  const PAGES = [days(50), days(50, 450), days(9, 900)];
  const page = (path, list) => `<html><body><form class="hits-sl-header" action="${path}/3384616!search"></form>
  <h1 class="hits-sl-result-count">109 results</h1>
  ${list.map((d, i) => `<div class="search-result-hit"><p class="search-hit-teaser-date">${fmt(d)}</p>
  <a class="search-hit-download-title" href="${path}/Testdaten-${d.getTime()}-${i}">Testdaten ${fmt(d)}</a></div>`).join('')}</body></html>`;
  let t = 0;
  const fetcher = async (url) => {
    t += 3000;
    const u = new URL(url);
    const list = u.pathname.replace(/\/3384616!search$/, '');
    const n = u.searchParams.get('pageNum');
    return new Response(page(list, n === null ? PAGES[0].slice(0, 10) : (PAGES[Number(n)] || [])), { status: 200 });
  };
  const { files } = await readAnnouncementLists(fetcher, { clock: () => t, now: NOW, sleep: async (ms) => { t += ms; } });
  assert.equal(ANNOUNCEMENT_LIST_BUDGET_MS, 60000);
  assert.deepEqual(files.map((f) => [f.records.length, f.partial]), Array(6).fill([109, false]));
});

test('hand a copied announcement back to editors (order 167b), an invented path: the overlay answers 404 for it, the plan never takes it again, undo makes it the plan\'s again and the next run copies it anew', async () => {
  const { default: worker } = await import('../tools/workers/dbg-edge/src/index.js');
  const e = {
    ...env(), IMPORT_TOKEN: 'import-token', ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live',
  };
  const w = world();
  await writeAnnouncements(e, {
    rows: [row(7)], plan: plan(), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  const overlay = (p) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/_overlay${p}.html`, { headers: { authorization: 'Bearer overlay-token' } }), e);
  assert.equal((await overlay(path(7))).status, 200, 'the copy is served');
  const api = (body, auth = 'Bearer import-token') => worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/announcements', {
    method: body ? 'POST' : 'GET', headers: { authorization: auth, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  }), e);
  assert.equal((await api({ path: path(7) }, 'Bearer wrong')).status, 401, 'signed in or the import token only');
  assert.equal((await api({ path: '/dbg-de/media/testdaten-1', undo: true })).status, 400);
  // the page leaves the feed (its way through DA: test/announcement-take-out.test.mjs)
  const handed = await releaseAnnouncement(e, `https://deutsche-boerse.goeslive.today${path(7)}`, 'Testdaten Redaktion');
  assert.deepEqual([handed.path, handed.state, handed.copy, handed.by], [path(7), 'released', true, 'Testdaten Redaktion']);
  assert.equal((await overlay(path(7))).status, 404, 'the DA document is served after its preview');
  const listed = await (await api()).json();
  assert.deepEqual(listed.released.map((r) => r.path), [path(7)]);
  // the next run reads nothing for it, and counts it
  const w2 = world();
  const r = await writeAnnouncements(e, {
    rows: [row(7)], plan: plan(), step: step(), fetcher: w2.fetcher, sleep: w2.sleep, clock: w2.clock,
  });
  assert.equal(w2.calls.length, 0);
  assert.deepEqual([r.summary.released, r.summary.left, r.summary.copied], [1, 0, 0]);
  assert.equal((await announcementStatus(e)).released, 1);
  // undo: the plan's again, copied anew at the next run
  const undone = await (await api({ path: path(7), undo: true })).json();
  assert.deepEqual([undone.state, undone.copy], ['copied', true]);
  assert.equal((await overlay(path(7))).status, 200);
  const w3 = world({ existing: [path(7)] });
  const r3 = await writeAnnouncements(e, {
    rows: [row(7)], plan: plan(), step: step(), fetcher: w3.fetcher, sleep: w3.sleep, clock: w3.clock,
  });
  assert.equal(r3.summary.added, 1, 'read from www again and republished (its own copy, not a page of the site)');
  const again = await api({ path: path(7), undo: true });
  assert.equal(again.status, 409, 'in the feed again');
  assert.match((await again.json()).message, /is not out of the feed/);
});

test('a list read only partly (order 184): the run record names it, the counts hold the last full read, nothing of the missing items is touched, the next full read restores it', async () => {
  const { listReads, shortReadCounts } = await import('../tools/workers/dbg-edge/src/import/announcements.js');
  // pure parts
  const files = (de, en, partial = false) => [
    { source: 'dbg-voting-rights', lang: 'de', records: Array(de).fill({}), total: 6, partial },
    { source: 'dbg-voting-rights', lang: 'en', records: Array(en).fill({}), total: en },
  ];
  const r1 = listReads(files(6, 2), {});
  assert.deepEqual(r1.short, []);
  assert.deepEqual(r1.lastFull, { 'dbg-voting-rights de': 6, 'dbg-voting-rights en': 2 });
  const r2 = listReads(files(4, 2, true), r1.lastFull);
  assert.deepEqual(r2.short, [{ list: 'dbg-voting-rights de', read: 4, www: 6, lastFull: 6 }]);
  assert.deepEqual(r2.lastFull, r1.lastFull, 'a short read does not lower the last full read');
  assert.deepEqual(listReads([{ source: 'dbg-ad-hoc', lang: 'en', records: Array(30).fill({}), total: 40 }], {}).short, [{
    list: 'dbg-ad-hoc en', read: 30, www: 40, lastFull: null,
  }], 'fewer items than www states is short too');
  assert.deepEqual(shortReadCounts({
    total: 959, copied: 875, exists: 1, released: 0,
  }, [{ list: 'dbg-regulatory en', read: 150, www: 190, lastFull: 190 }], { copied: 40, exists: 0, released: 0 }), {
    total: 999, copied: 915, exists: 1, released: 0, left: 83,
  });

  // the plan: 6 German items copied, then a run that reads only 4 of them
  const e = env();
  const rows = [1, 2, 3, 4, 5, 6].map((n) => row(n));
  const wa = world();
  await writeAnnouncements(e, {
    rows, files: files(6, 0), plan: plan(), step: step(), fetcher: wa.fetcher, sleep: wa.sleep, clock: wa.clock,
  });
  const before = e.IMPORTS.sql.prepare('SELECT COUNT(*) AS n FROM announcement_pages WHERE state = ?').get('copied').n;
  assert.equal(before, 6);
  const s1 = step();
  const wb = world();
  const r = await writeAnnouncements(e, {
    rows: rows.slice(0, 4), files: files(4, 0, true), plan: plan(), step: s1, fetcher: wb.fetcher, sleep: wb.sleep, clock: wb.clock,
  });
  assert.deepEqual([r.summary.total, r.summary.copied, r.summary.left], [6, 6, 0], 'the counts hold');
  assert.deepEqual(r.summary.partial, [{ list: 'dbg-voting-rights de', read: 4, www: 6, lastFull: 6 }]);
  assert.equal(wb.calls.length, 0, 'nothing read or written for the missing items');
  assert.equal(e.IMPORTS.sql.prepare('SELECT COUNT(*) AS n FROM announcement_pages WHERE state = ?').get('copied').n, 6, 'no state row removed');
  const s = await announcementStatus(e);
  assert.deepEqual([s.total, s.copied, s.partial[0].list], [6, 6, 'dbg-voting-rights de']);
  // the next full read: no partial left
  const wc = world();
  await writeAnnouncements(e, {
    rows, files: files(6, 0), plan: plan(), step: step(), fetcher: wc.fetcher, sleep: wc.sleep, clock: wc.clock,
  });
  assert.equal((await announcementStatus(e)).partial, undefined);
});

test('sitemap items (order 190): read once and kept, copied after the list items at the same pace, a 404 or redirect is gone and never written, the pilot cap holds, the list figures stay apart', async () => {
  const { gzipSync } = await import('node:zlib');
  const e = env();
  const SITEMAP = (lang) => `https://www.deutsche-boerse.com/service/sitemap/dbg-${lang}/sitemap_index.xml`;
  const file = (lang) => `http://www.deutsche-boerse.com/service-sitemap-dbg-${lang}-sitemap1.xml.gz`;
  const AD = 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen';
  // the German sitemap: one current list item (5) and four older items; 7 is gone (404), 8 redirects
  const urlset = `<urlset>${[5, 6, 7, 8, 9].map((n) => `<url><loc>${AD}/Testdaten-${n}</loc></url>`).join('')}</urlset>`;
  let now = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, at: now, redirect: init.redirect || null });
    now += 300;
    const u = new URL(url);
    if (u.pathname.endsWith('sitemap_index.xml')) {
      const lang = u.pathname.includes('/dbg-de/') ? 'de' : 'en';
      return new Response(`<sitemapindex><sitemap><loc>${file(lang)}</loc></sitemap></sitemapindex>`);
    }
    if (u.pathname.endsWith('.xml.gz')) return new Response(gzipSync(u.pathname.includes('dbg-de') ? urlset : '<urlset></urlset>'));
    if (u.host === 'www.deutsche-boerse.com') {
      const n = Number(u.pathname.split('-').pop());
      if (n === 7) return new Response('no', { status: 404 });
      if (n === 8) return new Response('', { status: 301, headers: { location: 'https://www.deutsche-boerse.com/dbg-de' } });
      return new Response(detail(n), { status: 200 });
    }
    if (u.host === 'main--dbg-com--moved-permanently.aem.page') return new Response('', { status: 404 });
    return new Response('{}', { status: 200 });
  };
  const sleep = async (ms) => { now += ms; };
  const clock = () => now;
  const list = [5, 4].map((n) => ({ ...row(n), url: `${AD}/Testdaten-${n}`, source: 'dbg-ad-hoc' }));
  const r = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 3 }), step: step(), fetcher, sleep, clock,
  });
  assert.equal(calls.filter((c) => /sitemap/.test(c.url)).length, 4, 'two indexes, two files, once');
  assert.deepEqual([r.summary.total, r.summary.copied, r.summary.left], [2, 2, 0], 'the list figures as before');
  assert.deepEqual(r.summary.sitemap, {
    total: 4, copied: 1, exists: 0, released: 0, gone: 2, failed: 0, left: 1, cap: 3, read: 5,
  });
  const www = calls.filter((c) => /ad-hoc-meldungen\/Testdaten-/.test(c.url));
  assert.deepEqual(www.map((c) => c.url.split('-').pop()), ['4', '5', '9', '8', '7'], 'the list items first (newest first by date), then the sitemap items newest first by id');
  www.slice(1).forEach((c, i) => assert.ok(c.at - www[i].at >= ANNOUNCEMENT_GAP_MS));
  assert.ok(www.slice(2).every((c) => c.redirect === 'manual'), 'a redirect is seen, not followed');
  const docs = e.IMPORTS.sql.prepare("SELECT path FROM docs WHERE path LIKE '%testdaten-7' OR path LIKE '%testdaten-8'").all();
  assert.equal(docs.length, 0, 'gone is never written');
  assert.deepEqual((await announcementStatus(e)).sitemap, r.summary.sitemap);
  // the next run: no sitemap read, the pilot cap reached
  calls.length = 0;
  const r2 = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 3 }), step: step(), fetcher, sleep, clock,
  });
  assert.equal(calls.filter((c) => /sitemap/.test(c.url)).length, 0);
  assert.equal(calls.filter((c) => c.url.startsWith('https://www.')).length, 0);
  assert.deepEqual([r2.summary.sitemap.copied, r2.summary.sitemap.left], [1, 1]);
  // all: the last one
  const r3 = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 'all' }), step: step(), fetcher, sleep, clock,
  });
  assert.deepEqual([r3.summary.sitemap.copied, r3.summary.sitemap.left, r3.summary.sitemap.cap], [2, 0, null]);
  // without the column the plan neither reads nor reports sitemap items
  const r4 = await writeAnnouncements(env(), {
    rows: list, plan: plan(), step: step(), ...world(),
  });
  assert.equal(r4.summary.sitemap, undefined);
});

test('the sign-up teaser (order 190): a new copy has it; a copy of the older page version gets it from its stored document, no www read, with the refresh column (the cap counts over runs, all does the rest); without the column nothing is refreshed and the older copies still count as copied', async () => {
  assert.ok(ANNOUNCEMENT_VERSION > ANNOUNCEMENT_TEXT_VERSION);
  const e = env();
  await writeAnnouncements(e, {
    rows: [row(1), row(2), row(3)], plan: plan(), step: step(), ...world(),
  });
  const html = (n) => e.IMPORTS.sql.prepare('SELECT html FROM docs WHERE path = ?').get(path(n)).html;
  assert.ok(html(1).includes(`<div>${signupTeaser('de')}</div>\n</main>`), 'a new copy has it');
  // the copies written before order 190: page version 2, no teaser
  const teaser = `<div>${signupTeaser('de')}</div>\n`;
  [1, 2, 3].forEach((n) => {
    e.IMPORTS.sql.prepare('UPDATE docs SET html = ? WHERE path = ?').run(html(n).replace(teaser, ''), path(n));
    e.IMPORTS.sql.prepare('UPDATE announcement_pages SET version = ? WHERE path = ?').run(ANNOUNCEMENT_TEXT_VERSION, path(n));
  });
  const rows = [row(1), row(2), row(3)];
  // without the column: nothing read, nothing written, the figures as before
  const w0 = world();
  const r0 = await writeAnnouncements(e, {
    rows, plan: plan(), step: step(), fetcher: w0.fetcher, sleep: w0.sleep, clock: w0.clock,
  });
  assert.equal(w0.calls.length, 0);
  assert.deepEqual([r0.summary.copied, r0.summary.left, r0.summary.refresh], [3, 0, undefined]);
  // the pilot: two
  const w = world();
  const r = await writeAnnouncements(e, {
    rows, plan: plan({ refresh: 2 }), step: step(), fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(w.calls.filter((c) => c.url.startsWith('https://www.')).length, 0, 'www is not read');
  const admin = w.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/')).map((c) => c.url.replace('https://admin.hlx.page/', '').replace('/moved-permanently/dbg-com/main', ''));
  assert.deepEqual(admin, [`preview${path(3)}`, `live${path(3)}`, `preview${path(2)}`, `live${path(2)}`], 'newest first by www id (not by the list\'s date)');
  assert.deepEqual(r.summary.refresh, {
    total: 3, refreshed: 2, failed: 0, left: 1, cap: 2,
  });
  assert.deepEqual([r.summary.copied, r.summary.left], [3, 0], 'the list figures as before');
  assert.ok(html(3).includes(teaser) && html(2).includes(teaser) && !html(1).includes(teaser));
  const v = e.IMPORTS.sql.prepare('SELECT path, version, refreshed FROM announcement_pages ORDER BY path').all();
  assert.deepEqual(v.map((x) => [x.version, Boolean(x.refreshed)]), [[2, false], [ANNOUNCEMENT_VERSION, true], [ANNOUNCEMENT_VERSION, true]]);
  assert.deepEqual((await announcementStatus(e)).refresh, r.summary.refresh);
  // the cap holds over runs; all does the rest
  const w2 = world();
  const r2 = await writeAnnouncements(e, {
    rows, plan: plan({ refresh: 2 }), step: step(), fetcher: w2.fetcher, sleep: w2.sleep, clock: w2.clock,
  });
  assert.equal(w2.calls.length, 0);
  assert.deepEqual([r2.summary.refresh.refreshed, r2.summary.refresh.left], [2, 1]);
  const r3 = await writeAnnouncements(e, {
    rows, plan: plan({ refresh: 'all' }), step: step(), ...world(),
  });
  assert.deepEqual(r3.summary.refresh, {
    total: 3, refreshed: 3, failed: 0, left: 0, cap: null,
  });
  assert.ok(html(1).includes(teaser));
  assert.equal((html(1).match(/class="teaser"/g) || []).length, 1, 'once');
});

test('the sitemaps stay read once (order 190, the 19:26 and 19:41 runs of 3 Dec): a list page www does not answer keeps what the plan stored (when the sitemaps were read, the last full reads); kept addresses count as read whatever the status says; a sitemap www does not answer at the first read is said in /api/status, not thrown', async () => {
  const { gzipSync } = await import('node:zlib');
  const { CONNECTORS } = await import('../tools/workers/dbg-edge/src/import/connectors.js');
  const AD = 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen';
  const urlset = `<urlset>${[5, 6].map((n) => `<url><loc>${AD}/Testdaten-${n}</loc></url>`).join('')}</urlset>`;
  let indexStatus = 200;
  let now = 0;
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    now += 300;
    const u = new URL(url);
    if (u.pathname.endsWith('sitemap_index.xml')) {
      if (indexStatus !== 200) return new Response('no', { status: indexStatus });
      return new Response(`<sitemapindex><sitemap><loc>http://www.deutsche-boerse.com/s-${u.pathname.includes('dbg-de') ? 'de' : 'en'}.xml.gz</loc></sitemap></sitemapindex>`);
    }
    if (u.pathname.endsWith('.xml.gz')) return new Response(gzipSync(u.pathname.includes('-de') ? urlset : '<urlset></urlset>'));
    if (u.host === 'www.deutsche-boerse.com') return new Response(detail(Number(u.pathname.split('-').pop())));
    if (u.host === 'main--dbg-com--moved-permanently.aem.page') return new Response('', { status: 404 });
    return new Response('{}');
  };
  const w = { fetcher, clock: () => now, sleep: async (ms) => { now += ms; } };
  const list = [{ ...row(4), url: `${AD}/Testdaten-4`, source: 'dbg-ad-hoc' }];
  const sitemapReads = () => calls.filter((c) => /sitemap|\.xml\.gz/.test(c)).length;
  // a sitemap www does not answer at the first read: said, not thrown; the list items are copied
  const e = env();
  indexStatus = 404;
  const r0 = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 1 }), step: step(), ...w,
  });
  assert.equal(r0.ok, false);
  assert.match(r0.error, /sitemap/);
  assert.equal(r0.summary.copied, 1);
  const s0 = await announcementStatus(e);
  assert.equal(s0.ok, false);
  assert.match(s0.stopped, /answered 404 for a sitemap/);
  assert.doesNotMatch(JSON.stringify(s0), /https?:|deutsche-boerse\.com/);
  // the next run reads them
  indexStatus = 200;
  calls.length = 0;
  const r1 = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 1 }), step: step(), ...w,
  });
  assert.equal(r1.ok, true);
  assert.equal(sitemapReads(), 4);
  assert.equal(r1.summary.sitemap.read, 2);
  // a list page www does not answer: the connector keeps what the plan stored
  await assert.rejects(CONNECTORS['www-announcements'].read(null, plan(), { env: e, fetcher: async () => new Response('no', { status: 404 }) }), /answered 404/);
  const stored = JSON.parse(e.IMPORTS.sql.prepare('SELECT body FROM announcement_status WHERE id = 1').get().body);
  assert.ok(stored.sitemapReadAt, 'when the sitemaps were read');
  assert.ok(stored.lastFull, 'the last full reads (order 184)');
  assert.match(stored.error, /a list page of www answered 404/);
  calls.length = 0;
  const r2 = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 1 }), step: step(), ...w,
  });
  assert.equal(sitemapReads(), 0, 'not read again');
  assert.equal(r2.summary.sitemap.read, 2);
  // a status without the read time (the 19:26 run's): the kept addresses count as read
  e.IMPORTS.sql.prepare('UPDATE announcement_status SET body = ?').run(JSON.stringify({ total: 1, copied: 1 }));
  calls.length = 0;
  const r3 = await writeAnnouncements(e, {
    rows: list, plan: plan({ sitemap: 1 }), step: step(), ...w,
  });
  assert.equal(sitemapReads(), 0, 'kept addresses: read');
  assert.deepEqual([r3.ok, r3.summary.sitemap.read, r3.summary.sitemap.copied], [true, 2, 1]);
});
