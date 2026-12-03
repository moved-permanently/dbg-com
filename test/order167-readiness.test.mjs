/* order 167: the readiness lines of the IR announcement plan, from /api/status importPlans
   (announcements: the plan's last run and the counts) and /api/news (the newest item of each
   list and its showcaseUrl). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcementPlanVerdict, announcementNewestVerdict } from '../tools/smoke/checks.mjs';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const status = (extra = {}) => ({
  at: '2026-12-03T11:50:00Z', ok: true, total: 999, copied: 30, exists: 1, failed: 0, left: 968, limit: 5, ...extra,
});

test('announcementPlanVerdict: the plan read and run lately, details copied N of M; the pilot WARNs, a stop by www FAILs, no run FAILs', () => {
  const pilot = announcementPlanVerdict(status(), NOW);
  assert.equal(pilot.status, 'WARN');
  assert.match(pilot.detail, /30 of 999 details copied/);
  assert.match(pilot.detail, /1 already a page of the site/);
  assert.match(pilot.detail, /pilot: 5 per list/);
  const full = announcementPlanVerdict(status({ limit: null, copied: 998, left: 0 }), NOW);
  assert.equal(full.status, 'OK');
  assert.match(full.detail, /998 of 999 details copied/);
  const backfill = announcementPlanVerdict(status({ limit: null, copied: 300, left: 698 }), NOW);
  assert.equal(backfill.status, 'WARN');
  assert.match(backfill.detail, /698 left/);
  const refused = announcementPlanVerdict(status({ ok: false, stopped: 'www.deutsche-boerse.com answered 429: stopped' }), NOW);
  assert.equal(refused.status, 'FAIL');
  assert.match(refused.detail, /answered 429/);
  assert.equal(announcementPlanVerdict(status({ at: '2026-12-03T10:00:00Z' }), NOW).status, 'FAIL', 'no run for 2 hours');
  assert.equal(announcementPlanVerdict(null, NOW).status, 'FAIL');
});

test('announcementNewestVerdict: the newest item of each list has its page on the showcase', () => {
  const lists = [
    { source: 'dbg-ad-hoc', lang: 'de', item: { title: 'Testdaten', showcaseUrl: 'https://deutsche-boerse.goeslive.today/x' } },
    { source: 'dbg-voting-rights', lang: 'en', item: { title: 'Testdaten Inc.', showcaseUrl: null, url: 'https://www.deutsche-boerse.com/y' } },
  ];
  const v = announcementNewestVerdict(lists);
  assert.equal(v.status, 'FAIL');
  assert.match(v.detail, /1 of 2 newest items have their page/);
  assert.match(v.detail, /dbg-voting-rights en: Testdaten Inc\./);
  lists[1].item.showcaseUrl = 'https://deutsche-boerse.goeslive.today/y';
  assert.equal(announcementNewestVerdict(lists).status, 'OK');
  assert.equal(announcementNewestVerdict([{ source: 'dbg-ad-hoc', lang: 'de', item: null }]).status, 'FAIL');
});

test('announcementPlanVerdict (order 167b): paths handed back to editors are named and do not count as left', () => {
  const v = announcementPlanVerdict(status({
    limit: null, copied: 997, exists: 1, released: 1, left: 0,
  }), NOW);
  assert.equal(v.status, 'OK');
  assert.match(v.detail, /997 of 999 details copied, 1 already a page of the site, 1 handed back to editors/);
});
