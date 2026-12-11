/* order 210: plan 9394's notice PDF from www's current link. On the cash market's FWB notices
   list every suspension has its own PDF (all named Sus_Announcement.pdf, each its own blob), so a
   fixed blob URL is one frozen notice. With a page as source and a link ending, the plan takes
   the newest matching file (the highest www blob id) on every run: the page, then the PDF at
   least 2.5 s later, both with a browser's user agent; the notice keeps its own date; an older
   notice never replaces a newer one kept; an unchanged notice still counts as checked, so the
   readiness check tells "unchanged at www" from "not read". Names and numbers invented. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { runPlan, linkOn } from '../tools/workers/dbg-edge/src/plans.js';
import { parseMapping } from '../tools/workers/dbg-edge/src/import/mapping.js';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { suspensionsVerdict } from '../tools/smoke/checks.mjs';

const PAGE = 'https://www.cashmarket.deutsche-boerse.com/cash-de/Informieren/fwb-bekanntmachungen/fwb-bekanntmachungen';
const blob = (id, name = 'Sus_Announcement.pdf') => `/resource/blob/${id}/${'a'.repeat(32)}/data/${name}`;
const entry = (date, id, name, what) => `<div class="teasable-search-result-link"><p class="search-result-date">${date}</p>
<a href="${blob(id, name)}" class="teasable-search-result-link" target="_blank"><h4 class="search-result-description">${what}</h4></a></div>`;
const listHtml = (ids) => `<html><a href="/cash-de/x">nav</a>${[
  entry('10. Dez. 2026', ids[0], 'Sus_Announcement.pdf', 'Aussetzung : TESTDATEN EINS'),
  entry('10. Dez. 2026', ids[1], 'Res_Announcement.pdf', 'Wiederaufnahme : TESTDATEN ZWEI'),
  entry('10. Dez. 2026', ids[2], 'Sus_Announcement.pdf', 'Aussetzung : TESTDATEN DREI'),
  entry('09. Dez. 2026', ids[3], 'Sus_Announcement.pdf', 'Aussetzung : TESTDATEN VIER'),
].join('\n')}</html>`;
const pdf = (ymd) => new TextEncoder().encode(`%PDF-1.4\n1 0 obj << /Creator (Testdaten) /CreationDate (D:${ymd}082113+01'00') >> endobj\n%%EOF\n`);

test('linkOn: of several links with the ending, the newest www file (the highest blob id), absolute; other links: the first; none: null', () => {
  const html = listHtml([5823266, 5823836, 5823846, 5822001]);
  assert.equal(linkOn(html, PAGE, 'Sus_Announcement.pdf'), `https://www.cashmarket.deutsche-boerse.com${blob(5823846)}`);
  assert.equal(linkOn(html, PAGE, 'res_announcement.pdf'), `https://www.cashmarket.deutsche-boerse.com${blob(5823836, 'Res_Announcement.pdf')}`);
  assert.equal(linkOn('<a href="a/x.csv">1</a><a href="b/x.csv">2</a>', 'https://h.example/p/', 'x.csv'), 'https://h.example/p/a/x.csv', 'no blob ids: the first');
  assert.equal(linkOn(html, PAGE, 'none.pdf'), null);
});

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}
const env = () => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ADMIN_API_KEY: 'admin-key',
  OVERLAY_TOKEN: 'overlay-token',
});
const PLAN = {
  plan: 'Testdaten 9394', number: 9394, connector: 'pdf-as-is', target: 'file-as-is', mapping: parseMapping(''), feed: 'connector', active: true,
  source: { kind: 'link', url: PAGE, link: 'Sus_Announcement.pdf' },
};
function world(ids, dates) {
  let now = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, at: now, ua: new Headers(init.headers || {}).get('user-agent') });
    now += 200;
    if (url === PAGE) return new Response(listHtml(ids));
    const id = Number((/\/blob\/(\d+)\//.exec(url) || [])[1]);
    if (dates[id]) return new Response(pdf(dates[id]), { headers: { 'content-type': 'application/pdf' } });
    return new Response('no', { status: 404 });
  };
  return {
    calls, fetcher, sleep: async (ms) => { now += ms; },
  };
}
const run = (e, w, at = '2026-12-11T02:23:00Z') => runPlan(e, PLAN, 'import plan', new Date(at), { fetcher: w.fetcher, sleep: w.sleep });
const suspensions = async (e) => (await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/suspensions'), e)).json());

test('plan 9394 from the page: the page, then the newest notice at least 2.5 s later (browser agent); kept with its own date and its own URL as source', async () => {
  const e = env();
  const w = world([5823266, 5823836, 5823846, 5822001], { 5823846: '20261210', 5823266: '20261210', 5822001: '20261209' });
  const r = await run(e, w);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(w.calls.map((c) => c.url), [PAGE, `https://www.cashmarket.deutsche-boerse.com${blob(5823846)}`]);
  assert.ok(w.calls[1].at - w.calls[0].at >= 2500, 'the PDF at least 2.5 s after the page');
  assert.ok(w.calls.every((c) => /Mozilla/.test(c.ua)));
  const { pdf: kept } = await suspensions(e);
  assert.equal(kept.date, '2026-12-10', 'the notice\'s own date');
  assert.equal(kept.source, `https://www.cashmarket.deutsche-boerse.com${blob(5823846)}`, 'the notice\'s own URL, not the page');
});

test('an older notice never replaces the newer one kept; an unchanged one is checked (read stays, checked moves on)', async () => {
  const e = env();
  await run(e, world([5823266, 5823836, 5823846, 5822001], { 5823846: '20261210' }), '2026-12-11T02:23:00Z');
  const first = (await suspensions(e)).pdf;
  // a page whose newest file is an older notice (a correction of 9 Dec put up later)
  const older = await run(e, world([5823266, 5823836, 5823900, 5822001], { 5823900: '20261209' }), '2026-12-12T02:23:00Z');
  assert.equal(older.ok, true);
  assert.equal(older.summary.changed, 0);
  assert.match(older.title, /älter/);
  const kept = (await suspensions(e)).pdf;
  assert.equal(kept.date, '2026-12-10');
  assert.equal(kept.read, first.read, 'not replaced');
  // the same notice again: unchanged, but checked
  const same = await run(e, world([5823266, 5823836, 5823846, 5822001], { 5823846: '20261210' }), '2026-12-13T02:23:00Z');
  assert.match(same.title, /unverändert/);
  const after = (await suspensions(e)).pdf;
  assert.equal(after.read, first.read);
  assert.ok(Date.parse(after.checked) > Date.parse(first.checked), 'checked on every run');
});

test('suspensionsVerdict: "unchanged at www" when the notice was checked lately though not changed; "not read" when it was not checked', () => {
  const NOW = Date.parse('2026-12-11T10:00:00Z');
  const body = {
    date: '2026-12-10', rows: [{}], notices: [{}],
  };
  const unchanged = suspensionsVerdict({ ...body, pdf: { date: '2026-12-02', read: '2026-12-03T02:23:00Z', checked: '2026-12-11T02:23:00Z' } }, NOW);
  assert.equal(unchanged.status, 'OK');
  assert.match(unchanged.detail, /unchanged at www since 2026-12-03, checked 2026-12-11/);
  const stale = suspensionsVerdict({ ...body, pdf: { date: '2026-12-02', read: '2026-12-03T02:23:00Z', checked: '2026-12-05T02:23:00Z' } }, NOW);
  assert.equal(stale.status, 'WARN');
  assert.match(stale.detail, /not read for 6 days/);
  const fresh = suspensionsVerdict({ ...body, pdf: { date: '2026-12-10', read: '2026-12-11T02:23:00Z', checked: '2026-12-11T02:23:00Z' } }, NOW);
  assert.equal(fresh.status, 'OK');
  assert.match(fresh.detail, /daily notice PDF of 2026-12-10, read 2026-12-11$/);
});
