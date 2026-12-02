/* order 141: the status watch: a probe of /api/status that failed in two consecutive runs fails the scheduled workflow "Status watch", whose report job opens, comments on or closes the alert issue */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeStatus, CHECKS } from '../tools/workers/dbg-edge/src/status.js';
import { twiceFailed, RUNS } from '../tools/alerts/status-watch-core.mjs';
import { failingChecks } from '../tools/alerts/alert-core.mjs';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const NOW = Date.UTC(2026, 11, 2, 8, 0);
const MIN = 60000;

test('summarizeStatus: recentRuns, the last 6 runs of each check, newest first (true = passed)', () => {
  const id = CHECKS[0].id;
  const rows = [0, 5, 10, 15, 20, 25, 30, 35].map((m, i) => ({
    check_id: id, at: NOW - m * MIN, ok: i === 1 || i === 2 ? 0 : 1, ms: 10, reason: i === 1 || i === 2 ? 'HTTP 503' : null,
  }));
  const s = summarizeStatus(rows, NOW + MIN);
  const c = s.checks.find((x) => x.id === id);
  assert.deepEqual(c.recentRuns, [true, false, false, true, true, true]);
  assert.equal(RUNS, 6, 'half an hour of runs: the watch runs every 30 minutes');
  assert.deepEqual(s.checks.find((x) => x.id === CHECKS[1].id).recentRuns, [], 'a check without runs');
});

const status = (checks, extra = {}) => ({
  everyMinutes: 5, fresh: true, checkedAt: new Date(NOW).toISOString(), checks, ...extra,
});
const check = (name, recentRuns, lastFailure = null) => ({
  id: name.toLowerCase(), name, up: recentRuns[0] ?? null, recentRuns, lastFailure,
});

test('twiceFailed: a check fails when two consecutive runs of the last 6 failed; one failure alone does not', () => {
  assert.deepEqual(twiceFailed(status([check('Pages', [true, true, true, true, true, true])])), []);
  assert.deepEqual(twiceFailed(status([check('News', [true, false, true, false, true, true])])), [], 'two failures, not consecutive');
  assert.deepEqual(twiceFailed(status([check('Search', [false, false, true, true, true, true], { at: '2026-12-02T07:55:00.000Z', reason: 'timeout after 5000 ms' })])), [
    'Search: 2 consecutive failed runs in the last 6 (last: timeout after 5000 ms)',
  ]);
  assert.deepEqual(twiceFailed(status([check('Dark site', [true, true, false, false, false, true])])), [
    'Dark site: 3 consecutive failed runs in the last 6',
  ], 'already passing again: still reported for the half hour it covers');
  assert.deepEqual(twiceFailed(status([check('A', [false, false]), check('B', [false, true])])).length, 1);
});

test('twiceFailed: no answer, no runs for 15 minutes, or no checks at all is a failure too (the probes stopped)', () => {
  assert.deepEqual(twiceFailed(null), ['status: /api/status did not answer as JSON']);
  assert.deepEqual(twiceFailed(status([check('Pages', [true])], { fresh: false, checkedAt: '2026-12-02T07:00:00.000Z' })), [
    'status: no probe run since 2026-12-02T07:00:00.000Z (the probes run every 5 minutes)',
  ]);
  assert.deepEqual(twiceFailed(status([])), ['status: no checks in the answer']);
  assert.deepEqual(twiceFailed({ checks: [{ name: 'Old', up: false }] , fresh: true }), ['status: the answer has no recentRuns (an older Worker?)']);
});

test('failingChecks("status"): the names the watch wrote, for the report job', () => {
  const json = JSON.stringify({ failing: ['Search: 2 consecutive failed runs in the last 6 (last: timeout after 5000 ms)'] });
  assert.deepEqual(failingChecks('status', json), ['Search: 2 consecutive failed runs in the last 6 (last: timeout after 5000 ms)']);
  assert.deepEqual(failingChecks('status', null), ['the check did not finish (no report)']);
});

test('the OpenAPI describes recentRuns', () => {
  const props = OPENAPI.components.schemas.StatusCheck.properties;
  assert.equal(props.recentRuns.type, 'array');
  assert.equal(props.recentRuns.items.type, 'boolean');
});

test('the workflow: every 30 minutes, reads /api/status only, the report job with issues: write on it alone, no secrets', () => {
  const y = readFileSync(new URL('../.github/workflows/status-watch.yaml', import.meta.url), 'utf8');
  assert.match(y, /^name: Status watch$/m);
  assert.match(y, /schedule:\n\s+- cron: '7,37 \* \* \* \*'/);
  assert.match(y, /^permissions:\n {2}contents: read$/m);
  assert.match(y, /node tools\/alerts\/status-watch\.mjs/);
  assert.match(y, /tools\/alerts\/failing\.mjs status status-watch\.json/);
  const report = y.slice(y.indexOf('\n  report:'));
  assert.match(report, /needs: \[watch\]/);
  assert.match(report, /if: always\(\) && github\.event_name == 'schedule'/);
  assert.match(report, /permissions:\n\s+contents: read\n\s+issues: write/);
  assert.equal((y.match(/issues: write/g) || []).length, 1);
  assert.match(report, /node tools\/alerts\/report\.mjs/);
  assert.doesNotMatch(y, /secrets\.|admin\.hlx|admin\.da|api\.cloudflare|wrangler/);
  assert.match(y, /deutsche-boerse\.goeslive\.today\/api\/status|tools\/alerts\/status-watch\.mjs/);
});
