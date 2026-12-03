/* order 190: plan 9600's list reads. (1) One read is one moment: each list page was cached at the
   edge for 15 minutes on its own, so a read mixed pages from before and after www changed a list
   (3 Dec 2026: www removed voting-rights items in the evening; an item at a page break, 5364576,
   was on neither of the two pages we held, and the read was not marked short). The plan now reads
   its list pages fresh, one after the other at the plan's pace, and a read with more items than
   www states is short too. (2) A list whose first page www does not answer (404 at 19:26 and 22:26)
   is a short read of that list, with www's answer; the other lists are read; only all six failing
   stops the run (a 403 or 429 stops it as before). Invented items ("Testdaten"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readAnnouncementLists, ANNOUNCEMENT_GAP_MS, ANNOUNCEMENT_LIST_BUDGET_MS,
} from '../tools/workers/dbg-edge/src/import/announcement-plan.js';
import { listReads } from '../tools/workers/dbg-edge/src/import/announcements.js';
import { CONNECTORS } from '../tools/workers/dbg-edge/src/import/connectors.js';
import { announcementPlanVerdict } from '../tools/smoke/checks.mjs';

const NOW = Date.parse('2026-12-03T22:00:00Z');
const fmt = (d) => d.toLocaleDateString('en-US', {
  month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC',
});
const page = (path, n, total) => `<html><body><form class="hits-sl-header" action="${path}/3384616!search"></form>
  <h1 class="hits-sl-result-count">${total} results</h1>
  ${Array.from({ length: n }, (_, i) => new Date(NOW - i * 86400000)).map((d, i) => `<div class="search-result-hit"><p class="search-hit-teaser-date">${fmt(d)}</p>
  <a class="search-hit-download-title" href="${path}/Testdaten-${i}">Testdaten ${i}</a></div>`).join('')}</body></html>`;

/** www on a fake clock: every list has 12 items on one search page; `firstStatus(path)` answers its first page */
function www({ firstStatus = () => 200 } = {}) {
  let t = 0;
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, at: t, init });
    t += 500;
    const u = new URL(url);
    const list = u.pathname.replace(/\/3384616!search$/, '');
    if (!u.search && firstStatus(list) !== 200) return new Response('no', { status: firstStatus(list) });
    return new Response(page(list, u.search ? 12 : 10, 12));
  };
  return {
    calls, fetcher, clock: () => t, sleep: async (ms) => { t += ms; },
  };
}

test('readAnnouncementLists: every list page fresh from www (not the 15-minute edge cache), one after the other at least ANNOUNCEMENT_GAP_MS apart, within the list budget', async () => {
  const w = www();
  const { files } = await readAnnouncementLists(w.fetcher, { clock: w.clock, now: NOW, sleep: w.sleep });
  assert.deepEqual(files.map((f) => [f.records.length, f.partial]), Array(6).fill([12, false]));
  assert.equal(w.calls.length, 12, 'a first page and one search page per list');
  w.calls.forEach((c) => {
    assert.equal(c.init.cache, 'no-store', c.url);
    assert.equal(c.init.cf, undefined, 'no edge cache');
  });
  w.calls.slice(1).forEach((c, i) => assert.ok(c.at - w.calls[i].at >= ANNOUNCEMENT_GAP_MS, `gap ${c.at - w.calls[i].at}`));
  assert.equal(ANNOUNCEMENT_LIST_BUDGET_MS, 60000, 'seven pages of the voting-rights lists at the pace fit');
});

test('readAnnouncementLists: a list whose first page www does not answer (404, 500) is a short read of that list with www\'s answer; the other lists are read; all six failing throws as before; a 403 still stops', async () => {
  const vr = '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen';
  const w = www({ firstStatus: (p) => (p === vr ? 404 : 200) });
  const { files } = await readAnnouncementLists(w.fetcher, { clock: w.clock, now: NOW, sleep: w.sleep });
  assert.deepEqual(files.map((f) => [`${f.source} ${f.lang}`, f.records.length, f.partial, f.failed ?? null]), [
    ['dbg-ad-hoc de', 12, false, null], ['dbg-ad-hoc en', 12, false, null],
    ['dbg-voting-rights de', 0, true, 404], ['dbg-voting-rights en', 12, false, null],
    ['dbg-regulatory de', 12, false, null], ['dbg-regulatory en', 12, false, null],
  ]);
  const all = www({ firstStatus: () => 500 });
  await assert.rejects(readAnnouncementLists(all.fetcher, { clock: all.clock, now: NOW, sleep: all.sleep }), /answered 500/);
  const refused = www({ firstStatus: (p) => (p === vr ? 403 : 200) });
  await assert.rejects(readAnnouncementLists(refused.fetcher, { clock: refused.clock, now: NOW, sleep: refused.sleep }), /answered 403/);
  assert.ok(refused.calls.length <= 5, 'nothing read after the refusal');
  // through the connector: no throw for one failing list
  const c = www({ firstStatus: (p) => (p === vr ? 404 : 200) });
  const read = await CONNECTORS['www-announcements'].read(null, {}, { fetcher: c.fetcher, clock: c.clock, sleep: c.sleep });
  assert.equal(read.files.length, 6);
});

test('listReads: a read with more items than www states is short too (pages of different moments); one www did not answer names its answer', () => {
  const f = (n, total, extra = {}) => ({
    source: 'dbg-voting-rights', lang: 'de', records: Array(n).fill({}), total, ...extra,
  });
  assert.deepEqual(listReads([f(284, 282)], { 'dbg-voting-rights de': 285 }).short, [{
    list: 'dbg-voting-rights de', read: 284, www: 282, lastFull: 285,
  }]);
  assert.deepEqual(listReads([f(282, 282)], {}).short, []);
  assert.deepEqual(listReads([f(0, null, { partial: true, failed: 404 })], { 'dbg-voting-rights de': 282 }).short, [{
    list: 'dbg-voting-rights de', read: 0, www: null, lastFull: 282, failed: 404,
  }]);
});

test('announcementPlanVerdict: a list www did not answer says so', () => {
  const v = announcementPlanVerdict({
    at: new Date().toISOString(),
    ok: true,
    total: 993,
    copied: 992,
    exists: 1,
    released: 0,
    failed: 0,
    left: 0,
    partial: [{
      list: 'dbg-voting-rights de', read: 0, www: null, lastFull: 282, failed: 404,
    }],
  });
  assert.equal(v.status, 'WARN');
  assert.match(v.detail, /dbg-voting-rights de only partly: 0 of 282 items \(last full read 282; www answered 404\)/);
});

test('shortReadCounts: a short list adds at most the items it is missing against its last full read (23:11 on 3 Dec: 5 known copies unseen, 3 of them www had removed, gave 993 copied of 991)', async () => {
  const { shortReadCounts } = await import('../tools/workers/dbg-edge/src/import/announcements.js');
  const short = [{
    list: 'dbg-voting-rights de', read: 280, www: 282, lastFull: 282,
  }];
  assert.deepEqual(shortReadCounts({
    total: 991, copied: 990, exists: 1, released: 0,
  }, short, { 'dbg-voting-rights de': { copied: 5 } }), {
    total: 993, copied: 992, exists: 1, released: 0, left: 0,
  });
  // two short lists, each capped on its own
  const two = [...short, {
    list: 'dbg-voting-rights en', read: 281, www: 282, lastFull: 282,
  }];
  assert.deepEqual(shortReadCounts({
    total: 990, copied: 989, exists: 1, released: 0,
  }, two, { 'dbg-voting-rights de': { copied: 5 }, 'dbg-voting-rights en': { copied: 1, released: 1 } }), {
    total: 993, copied: 992, exists: 1, released: 0, left: 0,
  });
});
