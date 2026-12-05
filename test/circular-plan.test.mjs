/* order 203: the Eurex circulars plan's writing (target circular-pages) and reading (connector
   eurex-circulars): without dbg-eurex's publish key nothing is read; with it each circular read
   once from www.eurex.com (a browser's agent, at least 2.5 s apart), a page of the site there
   already (the first Eurex batch's circular) left alone and counted, the copies stored, previewed
   and published on dbg-eurex with its own key, the pilot cap over runs, a 429 stops; the overlay
   serves the plan's copies only; the lists read fresh, the last 12 months, one failing list short.
   D1 on node:sqlite, fetches recorded, the clock and the waits fake. Texts invented. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import {
  writeCirculars, circularStatus, readCircularLists, CIRCULAR_GAP_MS,
} from '../tools/workers/dbg-edge/src/import/circular-plan.js';
import { overlay } from '../tools/workers/dbg-edge/src/import/index.js';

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
const row = (n, lang = 'en', date = `2026-11-${String(28 - n).padStart(2, '0')}`) => ({
  url: `${lang === 'en' ? EN : DE}/circular-${n === 0 ? 6 : n}`, lang, title: `0${n}0/2026: Testdaten ${n}`, date,
});
const detail = (n) => `<html><div class="topline"><div class="dbx-tagline-date__topline"> <span id="">Nov 2${n}, 2026</span><p class="dbx-tagline-date__items"> Eurex </p></div></div>
<div class="dbx-article-header"><h1 class="dbx-heading dbx-article-header__heading">Testdaten ${n}</h1><div class="dbx-article-header__teaser-text"> Eurex Circular 0${n}0/26 Testdaten ${n} </div></div>
<div class="dbx-container dbx-richtext"><div><p>Testdaten AG hat etwas eingeführt.</p></div></div></html>`;
const path = (n, lang = 'en') => (lang === 'en' ? `/ex-en/find/circulars/circular-${n}` : `/ex-de/ressourcen/rundschreiben/circular-${n}`);

function world({ www = () => 200, existing = [] } = {}) {
  let now = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    calls.push({
      url, at: now, ua: headers.get('user-agent'), auth: headers.get('authorization'),
    });
    now += 300;
    const u = new URL(url);
    if (u.host === 'www.eurex.com') {
      const n = Number(u.pathname.split('-').pop());
      const status = www(n);
      return new Response(status === 200 ? detail(n) : 'no', { status });
    }
    if (u.host === 'main--dbg-eurex--moved-permanently.aem.page') return new Response('', { status: existing.includes(u.pathname) ? 200 : 404 });
    return new Response('{}', { status: 200 });
  };
  return {
    calls, fetcher, clock: () => now, sleep: async (ms) => { now += ms; },
  };
}
const env = (extra = {}) => ({
  IMPORTS: d1(), ADMIN_API_KEY: 'com-key', ADMIN_API_KEY_EUREX: 'eurex-key', OVERLAY_TOKEN: 'overlay-token', ...extra,
});
const plan = (extra = {}) => ({ plan: 'Eurex circulars', number: 9610, ...extra });

test('writeCirculars: without dbg-eurex\'s publish key nothing is read or written, and /api/status says why', async () => {
  const e = env({ ADMIN_API_KEY_EUREX: undefined });
  const w = world();
  const r = await writeCirculars(e, {
    rows: [row(1)], plan: plan(), step: () => {}, fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /no publish key for dbg-eurex/);
  assert.equal(w.calls.length, 0);
  const s = await circularStatus(e);
  assert.equal(s.ok, false);
  assert.match(s.error, /no publish key for dbg-eurex/);
});

test('writeCirculars: each circular read once (a browser\'s agent, at least 2.5 s apart); the page of the site left alone and counted; the copies stored and published on dbg-eurex with its own key; the overlay serves them', async () => {
  const e = env();
  const w = world({ existing: [path(2)] });
  const r = await writeCirculars(e, {
    rows: [row(1), row(2), row(3, 'de')], plan: plan(), step: () => {}, fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.equal(r.ok, true);
  assert.deepEqual([r.summary.total, r.summary.copied, r.summary.exists, r.summary.left], [3, 2, 1, 0]);
  const www = w.calls.filter((c) => c.url.startsWith('https://www.eurex.com'));
  assert.deepEqual(www.map((c) => c.url.split('-').pop()), ['1', '3'], 'the existing page is not read');
  assert.ok(www.every((c) => /Mozilla\/5\.0/.test(c.ua)));
  www.slice(1).forEach((c, i) => assert.ok(c.at - www[i].at >= CIRCULAR_GAP_MS));
  const admin = w.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/'));
  assert.deepEqual(admin.map((c) => c.url.replace('https://admin.hlx.page/', '')), [
    `preview/moved-permanently/dbg-eurex/main${path(1)}`, `live/moved-permanently/dbg-eurex/main${path(1)}`,
    `preview/moved-permanently/dbg-eurex/main${path(3, 'de')}`, `live/moved-permanently/dbg-eurex/main${path(3, 'de')}`,
  ]);
  assert.ok(admin.every((c) => c.auth === 'token eurex-key'), 'dbg-eurex\'s key, not dbg-com\'s');
  const rows = e.IMPORTS.sql.prepare('SELECT path, state, number, published FROM circular_pages ORDER BY path').all().map((x) => ({ ...x }));
  assert.deepEqual(rows.map((x) => [x.path, x.state, x.number, x.published]), [
    [path(3, 'de'), 'copied', '030/2026', '2026-11-23'],
    [path(1), 'copied', '010/2026', '2026-11-21'],
    [path(2), 'exists', null, null],
  ]);
  // the overlay: the plan's copy with the overlay token; the existing page (no docs row) 404
  const ask = (p, token = 'overlay-token') => overlay(new Request(`https://eurex.goeslive.today/_overlay${p}.html`, { headers: { authorization: `Bearer ${token}` } }), e);
  const ours = await ask(path(1));
  assert.equal(ours.status, 200);
  assert.match(await ours.text(), /<h1>Testdaten 1<\/h1>/);
  assert.equal((await ask(path(2))).status, 404);
  assert.equal((await ask(path(1), 'wrong')).status, 401);
  // a later run reads nothing that is done
  const again = world();
  const r2 = await writeCirculars(e, {
    rows: [row(1), row(2), row(3, 'de')], plan: plan(), step: () => {}, fetcher: again.fetcher, sleep: again.sleep, clock: again.clock,
  });
  assert.equal(again.calls.length, 0);
  assert.deepEqual([r2.summary.copied, r2.summary.exists, r2.summary.left], [2, 1, 0]);
  const s = await circularStatus(e);
  assert.deepEqual([s.ok, s.total, s.copied, s.exists, s.failed, s.left], [true, 3, 2, 1, 0, 0]);
});

test('writeCirculars: the pilot (limit) caps every item ever taken, over runs; an item a list stops showing still counts; a 404 is failed and tried again; a 429 stops', async () => {
  const e = env();
  const rows = [row(1), row(2), row(3), row(4, 'de'), row(5, 'de')];
  const w = world({ www: (n) => (n === 2 ? 404 : 200) });
  const r = await writeCirculars(e, {
    rows, plan: plan({ limit: 3 }), step: () => {}, fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  assert.deepEqual([r.summary.copied, r.summary.failed, r.summary.left, r.summary.limit], [2, 1, 3, 3]);
  const w2 = world();
  const r2 = await writeCirculars(e, {
    rows: rows.slice(1), plan: plan({ limit: 3 }), step: () => {}, fetcher: w2.fetcher, sleep: w2.sleep, clock: w2.clock,
  });
  assert.deepEqual(w2.calls.filter((c) => c.url.startsWith('https://www.eurex.com')).map((c) => c.url.split('-').pop()), ['2'], 'the 404 tried again; no new one: the cap of 3 is taken');
  assert.deepEqual([r2.summary.copied, r2.summary.failed], [3, 0]);
  assert.equal(r2.summary.total, 5, 'circular 1, no longer in the list, still counts');
  // a new circular www refuses (429): the run stops there
  const w3 = world({ www: (n) => (n === 6 ? 429 : 200) });
  const r3 = await writeCirculars(e, {
    rows: [{ ...row(6), date: '2026-11-30' }, ...rows], plan: plan(), step: () => {}, fetcher: w3.fetcher, sleep: w3.sleep, clock: w3.clock,
  });
  assert.equal(w3.calls.filter((c) => c.url.startsWith('https://www.eurex.com')).length, 1, 'nothing read after the refusal');
  assert.equal(r3.ok, false);
  assert.match(r3.error, /www\.eurex\.com answered 429/);
  assert.match((await circularStatus(e)).stopped, /answered 429/);
  assert.doesNotMatch(JSON.stringify(await circularStatus(e)), /https?:/);
});

test('readCircularLists: both lists fresh from www.eurex.com at the plan\'s pace, the last 12 months only; a list www does not answer is short with its answer', async () => {
  const NOW = Date.parse('2026-12-04T10:00:00Z');
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const days = (n) => Array.from({ length: n }, (_, i) => new Date(NOW - i * 20 * 86400000));
  const page = (list, items) => `<html><form action="${new URL(list).pathname}/1234!search"></form>
    ${items.map((d, i) => `<a class="teasable-search-result-link" href="${new URL(list).pathname}/circular-${d.getTime() / 1000}${i}"><p class="search-result-date">Release date: ${fmt(d)}</p><h2 class="search-result-tagline">Circulars | Eurex</h2><h1 class="search-result-description">0${i}/2026: Testdaten</h1></a>`).join('')}</html>`;
  let t = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, at: t, init });
    t += 400;
    const u = new URL(url);
    const list = u.pathname.includes('/ex-de/') ? DE : EN;
    if (list === DE && !u.search && calls.length > 0 && u.pathname.endsWith('rundschreiben')) return new Response('no', { status: 404 });
    return new Response(page(list, u.search ? days(24) : days(10)));
  };
  const { files } = await readCircularLists(fetcher, { now: NOW, clock: () => t, sleep: async (ms) => { t += ms; } });
  const [en, de] = files;
  assert.ok(en.records.length > 10 && en.records.length < 24, `the last 12 months: ${en.records.length}`);
  assert.ok(en.records.every((x) => x.date >= '2025-12-03'));
  assert.deepEqual([de.records.length, de.partial, de.failed], [0, true, 404]);
  calls.forEach((c) => assert.equal(c.init.cache, 'no-store'));
  calls.slice(1).forEach((c, i) => assert.ok(c.at - calls[i].at >= CIRCULAR_GAP_MS));
});

test('the attachment PDFs (order 203b): kept as they came in files at the plan\'s pace, the page links our copy; one www does not answer links www and is copied in a later run, its link then put into the page; a too large one stays www; served from the Eurex host; /api/status counts them; the key flag', async () => {
  const { default: worker } = await import('../tools/workers/dbg-edge/src/index.js');
  const { importPlansStatus } = await import('../tools/workers/dbg-edge/src/plans.js');
  const e = env();
  const pdf = (n, size = 64) => {
    const b = new Uint8Array(size);
    b.set(new TextEncoder().encode(`%PDF-1.4 Testdaten ${n}`));
    return b;
  };
  const withPdfs = (n) => detail(n).replace('</html>', `<aside class="dbx-linklist dbx-linklist--aside"><h2 class="dbx-linklist__heading">Further information</h2><ul>
<li><a href="/resource/blob/700${n}1/aa/data/Testdaten_${n}_Attach1.pdf">Attachment 1</a></li>
<li><a href="/resource/blob/700${n}2/bb/data/Testdaten_${n}_Attach2.pdf">Attachment 2</a></li>
<li><a href="/resource/blob/700${n}3/cc/data/Testdaten_${n}_Big.pdf">Big</a></li></ul></aside></html>`);
  let secondUp = false;
  let now = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, at: now, ua: new Headers(init.headers || {}).get('user-agent') });
    now += 300;
    const u = new URL(url);
    if (u.host === 'www.eurex.com') {
      if (u.pathname.endsWith('Attach1.pdf')) return new Response(pdf(1));
      if (u.pathname.endsWith('Attach2.pdf')) return secondUp ? new Response(pdf(2)) : new Response('no', { status: 503 });
      if (u.pathname.endsWith('Big.pdf')) return new Response(pdf(3, 1950001));
      return new Response(withPdfs(Number(u.pathname.split('-').pop())));
    }
    if (u.host === 'main--dbg-eurex--moved-permanently.aem.page') return new Response('', { status: 404 });
    return new Response('{}');
  };
  const w = { fetcher, clock: () => now, sleep: async (ms) => { now += ms; } };
  const r = await writeCirculars(e, {
    rows: [row(1)], plan: plan(), step: () => {}, ...w,
  });
  assert.equal(r.ok, true);
  const www = calls.filter((c) => c.url.startsWith('https://www.eurex.com'));
  assert.deepEqual(www.map((c) => c.url.split('/').pop()), ['circular-1', 'Testdaten_1_Attach1.pdf', 'Testdaten_1_Attach2.pdf', 'Testdaten_1_Big.pdf']);
  www.slice(1).forEach((c, i) => assert.ok(c.at - www[i].at >= CIRCULAR_GAP_MS, 'one at a time, 2.5 s apart'));
  assert.ok(www.every((c) => /Mozilla/.test(c.ua)));
  const doc = () => e.IMPORTS.sql.prepare('SELECT html FROM docs WHERE path = ?').get(path(1)).html;
  assert.match(doc(), /href="\/ex-en\/find\/circulars\/files\/70011\/Testdaten_1_Attach1\.pdf"/);
  assert.match(doc(), /href="https:\/\/www\.eurex\.com\/resource\/blob\/70012\/bb\/data\/Testdaten_1_Attach2\.pdf"/);
  assert.match(doc(), /href="https:\/\/www\.eurex\.com\/resource\/blob\/70013\/cc\/data\/Testdaten_1_Big\.pdf"/);
  assert.deepEqual(r.summary.pdfs, {
    total: 3, copied: 1, failed: 1, left: 1, large: 1, bytes: 64,
  });
  assert.deepEqual((await circularStatus(e)).pdfs, r.summary.pdfs);
  // served from the Eurex host, as it came
  const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/ex-en/find/circulars/files/70011/Testdaten_1_Attach1.pdf'), { ...e, ORIGINS }, { waitUntil: () => {} });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), pdf(1));
  // the next run: the failed one again, its link put into the page, the page published again
  secondUp = true;
  calls.length = 0;
  const r2 = await writeCirculars(e, {
    rows: [row(1)], plan: plan(), step: () => {}, ...w,
  });
  assert.deepEqual(calls.filter((c) => c.url.startsWith('https://www.eurex.com')).map((c) => c.url.split('/').pop()), ['Testdaten_1_Attach2.pdf'], 'only the failed PDF; the circular is not read again');
  assert.ok(calls.some((c) => c.url.includes(`/live/moved-permanently/dbg-eurex/main${path(1)}`)));
  assert.match(doc(), /href="\/ex-en\/find\/circulars\/files\/70012\/Testdaten_1_Attach2\.pdf"/);
  assert.deepEqual(r2.summary.pdfs, {
    total: 3, copied: 2, failed: 0, left: 0, large: 1, bytes: 128,
  });
  // a 403 for a PDF stops the run
  const e3 = env();
  const refusing = async (url, init) => (url.endsWith('Attach1.pdf') ? new Response('no', { status: 403 }) : fetcher(url, init));
  const r3 = await writeCirculars(e3, {
    rows: [row(2), row(3)], plan: plan(), step: () => {}, fetcher: refusing, clock: w.clock, sleep: w.sleep,
  });
  assert.equal(r3.ok, false);
  assert.match(r3.error, /answered 403 for a PDF/);
  // the key flag: yes or no for each site, never the key
  const s = await importPlansStatus(e);
  assert.deepEqual(s.publishKeys, { 'dbg-com': true, 'dbg-eurex': true });
  assert.deepEqual((await importPlansStatus({ IMPORTS: d1() })).publishKeys, { 'dbg-com': false, 'dbg-eurex': false });
});

test('a copy of page version 1 (no Eurex theme) is refreshed from its stored page: the theme row put in, published again on dbg-eurex, no www read, before new circulars; it still counts as copied and the pilot cap is not used up', async () => {
  const { CIRCULAR_VERSION } = await import('../tools/workers/dbg-edge/src/import/circular-plan.js');
  // order 207: page version 3 (the pictures kept); a copy of version 1 goes straight to it
  assert.equal(CIRCULAR_VERSION, 3);
  const e = env();
  const w = world();
  await writeCirculars(e, {
    rows: [row(1), row(2)], plan: plan({ limit: 2 }), step: () => {}, fetcher: w.fetcher, sleep: w.sleep, clock: w.clock,
  });
  const doc = (n) => e.IMPORTS.sql.prepare('SELECT html FROM docs WHERE path = ?').get(path(n)).html;
  const THEME = '<div><div>Theme</div><div>eurex</div></div>';
  assert.ok(doc(1).includes(THEME), 'a new copy has the theme');
  // the pilot's copies of 4 Dec: version 1, no theme
  [1, 2].forEach((n) => {
    e.IMPORTS.sql.prepare('UPDATE docs SET html = ? WHERE path = ?').run(doc(n).replace(THEME, ''), path(n));
    e.IMPORTS.sql.prepare('UPDATE circular_pages SET version = 1 WHERE path = ?').run(path(n));
  });
  const w2 = world();
  const r = await writeCirculars(e, {
    rows: [row(1), row(2), row(3)], plan: plan({ limit: 2 }), step: () => {}, fetcher: w2.fetcher, sleep: w2.sleep, clock: w2.clock,
  });
  assert.equal(w2.calls.filter((c) => c.url.startsWith('https://www.eurex.com')).length, 0, 'no www read, and no new circular: the cap of 2 is taken');
  assert.deepEqual(w2.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/live')).map((c) => c.url.split('/main').pop()), [path(1), path(2)]);
  [1, 2].forEach((n) => assert.equal((doc(n).match(/<div>Theme<\/div>/g) || []).length, 1));
  assert.deepEqual(e.IMPORTS.sql.prepare('SELECT version FROM circular_pages ORDER BY path').all().map((x) => x.version), [3, 3]);
  assert.deepEqual([r.summary.copied, r.summary.left, r.summary.refreshed], [2, 1, 2]);
  // the next run: nothing to refresh
  const w3 = world();
  await writeCirculars(e, {
    rows: [row(1), row(2), row(3)], plan: plan({ limit: 2 }), step: () => {}, fetcher: w3.fetcher, sleep: w3.sleep, clock: w3.clock,
  });
  assert.equal(w3.calls.filter((c) => c.url.startsWith('https://admin.hlx.page/')).length, 0);
});
