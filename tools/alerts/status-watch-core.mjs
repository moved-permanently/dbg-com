/**
 * The status watch (order 141): which probes of /api/status failed in two consecutive runs.
 * /api/status lists each check's last RUNS runs (recentRuns, newest first); the watch runs every
 * 30 minutes, so it sees every run since the last watch and an outage between two watches is not
 * missed. A status that stopped (no answer, no run for 15 minutes, no checks) is a failure too:
 * then the probes themselves are down. Tests: test/status-watch.test.mjs.
 */

export const RUNS = 6;

/** the longest run of failed runs among the first RUNS entries */
const streak = (runs) => runs.slice(0, RUNS).reduce(([best, now], ok) => (ok === false ? [Math.max(best, now + 1), now + 1] : [best, 0]), [0, 0])[0];

/** the failing checks by name, [] when the status is fine */
export function twiceFailed(body) {
  if (!body || typeof body !== 'object') return ['status: /api/status did not answer as JSON'];
  if (!Array.isArray(body.checks) || !body.checks.length) return ['status: no checks in the answer'];
  if (body.fresh === false) return [`status: no probe run since ${body.checkedAt || 'ever'} (the probes run every ${body.everyMinutes || 5} minutes)`];
  if (body.checks.some((c) => !Array.isArray(c.recentRuns))) return ['status: the answer has no recentRuns (an older Worker?)'];
  return body.checks.flatMap((c) => {
    const n = streak(c.recentRuns);
    if (n < 2) return [];
    const reason = c.lastFailure?.reason ? ` (last: ${c.lastFailure.reason})` : '';
    return [`${c.name || c.id}: ${n} consecutive failed runs in the last ${RUNS}${reason}`];
  });
}
