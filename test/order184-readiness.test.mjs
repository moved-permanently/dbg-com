/* order 184: the readiness line of plan 9600 warns when the last run read an IR list only partly
   (the 14:11 UTC run on 3 Dec read 150 of the English regulatory list's 190 items) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcementPlanVerdict } from '../tools/smoke/checks.mjs';

const NOW = Date.parse('2026-12-03T14:15:00Z');

test('announcementPlanVerdict: a list read only partly WARNs and names it with the last full read', () => {
  const v = announcementPlanVerdict({
    at: '2026-12-03T14:11:45Z', ok: true, total: 999, copied: 915, exists: 1, released: 0, failed: 0, left: 83, limit: null,
    partial: [{ list: 'dbg-regulatory en', read: 150, www: 190, lastFull: 190 }],
  }, NOW);
  assert.equal(v.status, 'WARN');
  assert.match(v.detail, /last run read dbg-regulatory en only partly: 150 of 190 items \(last full read 190\); counts held from the last full read/);
  assert.match(v.detail, /915 of 999 details copied/);
});
