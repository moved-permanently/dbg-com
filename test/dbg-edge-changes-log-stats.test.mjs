/* order 175: how deep the publish feed's admin log read reaches. The read stops after 10 pages and
   then says truncated; with plan 9600 publishing 25 announcements every 15 minutes the 24-hour
   window may need more. The Worker's own read now counts, per page, the log entries and their
   oldest and newest time, and whether it stopped at the page cap; the cron's copy keeps the
   counts of its last full read; /api/status shows them (counts and times only); an answer says
   why it is truncated: more than 200 matched (limit), the log read was cut (log), since clamped
   to 7 days (since). Invented log entries, nothing personal. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  logPageStats, readSiteLog, MAX_LOG_PAGES,
} from '../tools/workers/dbg-edge/src/changes-log.js';
import { mergeCopy, copyLogStatus } from '../tools/workers/dbg-edge/src/changes-copy.js';
import { truncationReasons } from '../tools/workers/dbg-edge/src/changes.js';

const T = (m) => Date.parse('2026-12-03T09:00:00Z') + m * 60000;
const entry = (m, path = `/dbg-de/testdaten-${m}`, route = 'live', method = 'POST') => ({
  timestamp: T(m), route, method, path, status: 200, user: 'testdaten@example.com',
});

test('logPageStats: how many log entries a page holds (all of them, previews too) and their oldest and newest time', () => {
  assert.deepEqual(logPageStats([entry(5), entry(1, '/x', 'preview'), entry(3), { timestamp: 'kaputt' }]), {
    entries: 4, oldest: '2026-12-03T09:01:00.000Z', newest: '2026-12-03T09:05:00.000Z',
  });
  assert.deepEqual(logPageStats([]), { entries: 0, oldest: null, newest: null });
  assert.equal(MAX_LOG_PAGES, 10);
});

test('readSiteLog: the pages it read with their counts, and cut when it stopped at the page cap with a next page left', async () => {
  const saved = globalThis.fetch;
  const calls = [];
  // 12 pages of 3 entries, newest first, each linking the next
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    const n = Number(new URL(u).searchParams.get('page') || 0);
    const entries = [0, 1, 2].map((i) => entry(100 - n * 3 - i));
    const next = n < 11 ? `https://admin.hlx.page/log/moved-permanently/dbg-com/main?page=${n + 1}` : undefined;
    return new Response(JSON.stringify({ entries, links: next ? { next } : {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const r = await readSiteLog({ LOG_KEY_COM: 'log-key' }, 'dbg-com', T(0), T(200));
    assert.equal(calls.length, 10);
    assert.equal(r.truncated, true);
    assert.equal(r.log.cut, true);
    assert.equal(r.log.pages.length, 10);
    assert.deepEqual(r.log.pages[0], { entries: 3, oldest: '2026-12-03T10:38:00.000Z', newest: '2026-12-03T10:40:00.000Z' });
    assert.ok(!JSON.stringify(r.log).includes('example.com'), 'nothing personal');
  } finally {
    globalThis.fetch = saved;
  }
});

test('mergeCopy keeps the counts of the last full read (an incremental read does not replace them) and of the last read', () => {
  const full = mergeCopy(null, { items: [], truncated: true, log: { pages: [{ entries: 1000, oldest: 'a', newest: 'b' }], cut: true } }, { now: T(0), fromMs: T(-1440), full: true });
  assert.deepEqual(full.fullLog, { at: new Date(T(0)).toISOString(), pages: [{ entries: 1000, oldest: 'a', newest: 'b' }], cut: true });
  const inc = mergeCopy(full, { items: [], truncated: false, log: { pages: [{ entries: 12, oldest: 'c', newest: 'd' }], cut: false } }, { now: T(1), fromMs: T(-1440), full: false });
  assert.deepEqual(inc.fullLog, full.fullLog);
  assert.deepEqual(inc.lastLog, { at: new Date(T(1)).toISOString(), pages: [{ entries: 12, oldest: 'c', newest: 'd' }], cut: false });
});

test('copyLogStatus: per site the last full read in counts: pages, entries per page, oldest and newest entry reached, cut, the window start', () => {
  const copy = {
    fromMs: T(-1440),
    readAt: T(1),
    truncated: false,
    fullLog: {
      at: '2026-12-03T09:00:00.000Z',
      pages: [{ entries: 1000, oldest: '2026-12-03T05:00:00.000Z', newest: '2026-12-03T09:00:00.000Z' }, { entries: 400, oldest: '2026-12-02T09:00:00.000Z', newest: '2026-12-03T05:00:00.000Z' }],
      cut: false,
    },
    items: [{ path: '/x' }],
  };
  assert.deepEqual(copyLogStatus({ 'dbg-com': copy }), {
    'dbg-com': {
      readAt: new Date(T(1)).toISOString(),
      windowFrom: new Date(T(-1440)).toISOString(),
      entries: 1,
      fullRead: {
        at: '2026-12-03T09:00:00.000Z', pages: 2, entriesPerPage: [1000, 400], oldest: '2026-12-02T09:00:00.000Z', newest: '2026-12-03T09:00:00.000Z', cut: false,
      },
    },
  });
  assert.deepEqual(copyLogStatus(null), {});
  assert.equal(copyLogStatus({ 'dbg-com': { ...copy, fullLog: undefined } })['dbg-com'].fullRead, null, 'a copy from before order 175');
});

test('truncationReasons: why an answer is truncated, in words a reader can act on', () => {
  assert.deepEqual(truncationReasons({
    clamped: false, total: 300, shown: 200, logCut: false,
  }), ['limit']);
  assert.deepEqual(truncationReasons({
    clamped: true, total: 10, shown: 10, logCut: true,
  }), ['since', 'log']);
  assert.deepEqual(truncationReasons({
    clamped: false, total: 10, shown: 10, logCut: false,
  }), []);
});
