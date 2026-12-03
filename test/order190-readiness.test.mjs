/* order 190: the readiness line of plan 9600 warns while the sitemap items are being copied, and
   names them apart from the list items */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcementPlanVerdict } from '../tools/smoke/checks.mjs';

const NOW = Date.parse('2026-12-03T19:00:00Z');
const base = {
  at: '2026-12-03T18:56:30Z', ok: true, total: 999, copied: 998, exists: 1, released: 0, failed: 0, left: 0, limit: null,
};

test('announcementPlanVerdict: sitemap items left WARN with their counts; all done is OK and says so', () => {
  const v = announcementPlanVerdict({
    ...base,
    sitemap: {
      total: 373, copied: 24, exists: 0, released: 0, gone: 1, failed: 0, left: 348, cap: 25, read: 459,
    },
  }, NOW);
  assert.equal(v.status, 'WARN');
  assert.match(v.detail, /sitemap items: 24 of 373 copied, 1 gone, 348 left \(pilot: at most 25\)/);
  assert.match(v.detail, /998 of 999 details copied/);
  const done = announcementPlanVerdict({
    ...base,
    sitemap: {
      total: 373, copied: 360, exists: 0, released: 0, gone: 13, failed: 0, left: 0, cap: null, read: 459,
    },
  }, NOW);
  assert.equal(done.status, 'OK');
  assert.match(done.detail, /sitemap items: 360 of 373 copied, 13 gone/);
  const pilotDone = announcementPlanVerdict({
    ...base,
    sitemap: {
      total: 373, copied: 25, exists: 0, released: 0, gone: 0, failed: 0, left: 348, cap: 25, read: 459,
    },
  }, NOW);
  assert.equal(pilotDone.status, 'WARN', 'the pilot waits for the go: still items left');
});

test('announcementPlanVerdict: copies waiting for the sign-up teaser WARN with their counts; all refreshed is OK and says so', () => {
  const v = announcementPlanVerdict({
    ...base,
    refresh: {
      total: 1023, refreshed: 25, failed: 0, left: 998, cap: 25,
    },
  }, NOW);
  assert.equal(v.status, 'WARN');
  assert.match(v.detail, /sign-up teaser: 25 of 1023 copies refreshed, 998 left \(pilot: at most 25\)/);
  const failed = announcementPlanVerdict({
    ...base,
    refresh: {
      total: 1023, refreshed: 1020, failed: 3, left: 3, cap: null,
    },
  }, NOW);
  assert.match(failed.detail, /1020 of 1023 copies refreshed, 3 failed this run, 3 left/);
  const done = announcementPlanVerdict({
    ...base,
    refresh: {
      total: 1023, refreshed: 1023, failed: 0, left: 0, cap: null,
    },
  }, NOW);
  assert.equal(done.status, 'OK');
  assert.match(done.detail, /sign-up teaser: 1023 of 1023 copies refreshed/);
});
