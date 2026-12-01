import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusView } from '../blocks/status-board/status-core.js';

// order 104: the demo block for GET /api/status
const body = {
  everyMinutes: 5,
  checkedAt: '2026-12-01T20:15:00.000Z',
  fresh: true,
  checks: [
    {
      id: 'news-eurex-circulars', name: 'News: Eurex circulars', up: true, uptime24h: 99.7, runs24h: 288, p50Ms: 412, p95Ms: 1210, lastFailure: { at: '2026-12-01T09:40:00.000Z', reason: 'timeout after 5000 ms' },
    },
    {
      id: 'graphql', name: 'GraphQL engine', up: false, uptime24h: 50, runs24h: 2, p50Ms: 3, p95Ms: 4, lastFailure: { at: '2026-12-01T20:15:00.000Z', reason: 'no data' },
    },
    {
      id: 'database', name: 'Instrument database', up: null, uptime24h: null, runs24h: 0, p50Ms: null, p95Ms: null, lastFailure: null,
    },
  ],
  darksite: { dbg: { on: false }, eurex: { on: true, since: '2026-12-01T19:00:00.000Z' } },
};

test('statusView: one row per check, the state in words (not by colour alone), numbers formatted', () => {
  const v = statusView(body, 'en');
  assert.deepEqual(v.rows[0], {
    id: 'news-eurex-circulars', name: 'News: Eurex circulars', state: 'up', label: 'Up', uptime: '99.7 %', p50: '412 ms', p95: '1,210 ms', lastFailure: '1 Dec, 10:40: timeout after 5000 ms',
  });
  assert.deepEqual([v.rows[1].state, v.rows[1].label], ['down', 'Down']);
  assert.deepEqual([v.rows[2].state, v.rows[2].label, v.rows[2].uptime, v.rows[2].p50, v.rows[2].lastFailure], ['unknown', 'No run yet', '–', '–', '–']);
  assert.equal(v.summary, '1 of 3 checks up · checked 1 Dec, 21:15 (every 5 minutes)');
  assert.equal(v.darksite, 'Dark site: Deutsche Börse Group off, Eurex on since 1 Dec, 20:00');
  assert.equal(v.stale, false);
});

test('statusView: German labels; stale when no run for 15 minutes', () => {
  const v = statusView({ ...body, fresh: false }, 'de');
  assert.deepEqual([v.rows[0].label, v.rows[1].label, v.rows[2].label], ['In Betrieb', 'Gestört', 'Noch nicht geprüft']);
  assert.equal(v.rows[0].uptime, '99,7 %');
  assert.equal(v.stale, true);
  assert.match(v.summary, /^1 von 3 Prüfungen in Betrieb · geprüft 01\.12\., 21:15/);
});
