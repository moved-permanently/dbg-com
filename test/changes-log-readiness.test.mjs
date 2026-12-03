/* order 175: a readiness line for how deep the publish feed's admin log read reaches
   (/api/status changesLog): OK while the last full read covers the 24-hour window, WARN from 8
   of its 10 pages (the backfill's busiest day needed 3 of dbg-com's), FAIL when it was cut. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changesLogVerdict } from '../tools/smoke/checks.mjs';

const site = (pages, cut = false) => ({
  readAt: '2026-12-03T11:15:25.000Z',
  windowFrom: '2026-12-02T11:00:00.000Z',
  entries: 1025,
  fullRead: {
    at: '2026-12-03T10:39:25.000Z', pages, entriesPerPage: Array(pages).fill(1000), oldest: '2026-12-02T10:01:06.690Z', newest: '2026-12-03T10:29:08.538Z', cut,
  },
});

test('changesLogVerdict: pages of 10 per site, OK, WARN from 8, FAIL when cut; missing counts WARN', () => {
  const ok = changesLogVerdict({ 'dbg-com': site(3), 'dbg-eurex': site(2) });
  assert.equal(ok.status, 'OK');
  assert.match(ok.detail, /dbg-com 3 of 10 log pages \(1,000 entries a page\), back to 2 Dec 10:01 UTC; dbg-eurex 2 of 10/);
  assert.equal(changesLogVerdict({ 'dbg-com': site(8), 'dbg-eurex': site(2) }).status, 'WARN');
  const cut = changesLogVerdict({ 'dbg-com': site(10, true), 'dbg-eurex': site(2) });
  assert.equal(cut.status, 'FAIL');
  assert.match(cut.detail, /dbg-com cut at 10 pages/);
  assert.equal(changesLogVerdict({ 'dbg-com': { ...site(3), fullRead: null } }).status, 'WARN', 'no full read counted yet');
  assert.equal(changesLogVerdict(undefined).status, 'WARN');
});
