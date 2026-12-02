/**
 * Failure alerts of the scheduled checks (order 135): the pure parts. One GitHub issue per
 * workflow ("Scheduled check failed: <workflow>", label monitoring) while its scheduled runs fail:
 * opened by the first failed run, commented by every further one, commented and closed by the
 * next scheduled run that passes. The text names the run, the time in Frankfurt and the failing
 * checks by job; it is redacted (no tokens, e-mail addresses or hosts other than the public ones).
 * report.mjs does the GitHub calls, failing.mjs names a job's failing checks.
 * Tests: test/alerts.test.mjs.
 */

export const LABEL = 'monitoring';
export const TITLE_PREFIX = 'Scheduled check failed: ';
export const SIMULATED = 'simulated failure (a simulate_failure test run: nothing is broken)';
const MAX_NAMES = 20;
const MAX_NAME = 200;

export const issueTitle = (workflow) => `${TITLE_PREFIX}${workflow}`;

const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short',
});
/** "2 Dec 2026, 14:17 CET" */
export const frankfurtTime = (date) => TIME.format(date);

/** the hosts a text may name: the public showcase hosts, www and GitHub */
const PUBLIC_HOSTS = new Set(['deutsche-boerse.goeslive.today', 'eurex.goeslive.today', 'dbg-nextjs.goeslive.today',
  'github.com', 'www.deutsche-boerse.com', 'www.eurex.com']);
const TLDS = 'com|net|org|io|dev|app|live|page|today|de|eu|cloud|co|info|biz|xyz|example|internal|local|test';
const BARE_HOST = new RegExp(`\\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLDS})\\b`, 'gi');

/** a text without tokens, e-mail addresses and hosts other than the public ones */
export function redact(text) {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]')
    .replace(/\beyJ[\w-]*\.[\w-]+\.[\w-]*/g, '[redacted]')
    .replace(/\b(?=[A-Za-z0-9_]*\d)(?=[A-Za-z0-9_]*[A-Za-z])[A-Za-z0-9_]{32,}\b/g, '[redacted]')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s:?#]+)/gi, (all, scheme, host) => (PUBLIC_HOSTS.has(host.toLowerCase()) ? all : `${scheme}[host]`))
    .replace(BARE_HOST, (host) => (PUBLIC_HOSTS.has(host.toLowerCase()) ? host : '[host]'));
}

const capped = (names) => {
  const list = names.map((n) => redact(n).slice(0, MAX_NAME));
  return list.length > MAX_NAMES ? [...list.slice(0, MAX_NAMES), `… and ${list.length - MAX_NAMES} more`] : list;
};
const NO_REPORT = 'the check did not finish (no report)';
const parse = (content) => {
  try {
    return content ? JSON.parse(content) : null;
  } catch {
    return null;
  }
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * the failing checks of a job by name, from its output: `readiness` (the lines of
 * tools/smoke/demo-check.mjs: the names of the FAIL lines, not their detail), `health` (the
 * counts of tools/health/nightly.mjs's report), `api-smoke` (the failed requests of its report)
 * or `status` (the probes the status watch names, order 141)
 */
export function failingChecks(kind, content) {
  if (kind === 'readiness') {
    const names = String(content || '').split('\n').map((l) => /^FAIL\s+(.+?)\s{2}\(\d+ ms\)/.exec(l)?.[1]).filter(Boolean);
    return names.length ? capped(names) : ['the check did not finish (no FAIL lines)'];
  }
  const report = parse(content);
  if (!report || typeof report !== 'object') return [NO_REPORT];
  if (kind === 'health') {
    const counts = Object.entries(report.counts || {}).filter(([, n]) => n > 0);
    return counts.length
      ? capped(counts.map(([check, n]) => `${check} (${check === 'links' ? plural(n, 'broken link', 'broken links') : plural(n, 'page', 'pages')})`))
      : ['(no failing check named in the report)'];
  }
  if (kind === 'status') {
    // the status watch (order 141): the names it wrote
    return Array.isArray(report.failing) && report.failing.length ? capped(report.failing) : ['(no failing probe named in the report)'];
  }
  if (kind === 'api-smoke') {
    const failed = (report.results || []).filter((r) => r.problems?.length).map((r) => r.what);
    return failed.length ? capped(failed) : ['(no failing request named in the report)'];
  }
  return [NO_REPORT];
}

/**
 * the run's result over its jobs (`needs` as toJSON(needs) gives it) and each failed job with its
 * failing checks: failure when a job failed; success when every job passed; none otherwise (a
 * cancelled or skipped run says nothing). A simulation is a failure of the job "simulated".
 */
export function jobResults(needs, { simulate = false } = {}) {
  if (simulate) return { result: 'failure', jobs: [{ job: 'simulated', failing: [SIMULATED] }] };
  const entries = Object.entries(needs || {});
  const failed = entries.filter(([, j]) => j?.result === 'failure');
  if (failed.length) {
    return {
      result: 'failure',
      jobs: failed.map(([job, j]) => {
        const names = parse(j.outputs?.failing);
        return { job, failing: Array.isArray(names) && names.length ? capped(names) : ['(no check names: see the run)'] };
      }),
    };
  }
  const passed = entries.length > 0 && entries.every(([, j]) => j?.result === 'success');
  return { result: passed ? 'success' : 'none', jobs: [] };
}

const lines = (jobs) => jobs.map((j) => `- ${redact(j.job)}: ${j.failing.join('; ')}`).join('\n');

export function issueBody({
  workflow, runUrl, at, jobs,
}) {
  return `The scheduled run of **${redact(workflow)}** failed.

- Run: ${redact(runUrl)}
- Time: ${frankfurtTime(at)} (Frankfurt)

Failing checks:

${lines(jobs)}

Opened by the workflow's report job (tools/alerts/report.mjs). A later failed run adds a comment;
the issue is closed with a comment when the next scheduled run of this workflow passes. Close it by
hand once the cause is known and fixed (docs/demo-day.md).
`;
}

export const failureComment = ({ runUrl, at, jobs }) => `Failed again: ${frankfurtTime(at)} (Frankfurt), ${redact(runUrl)}

${lines(jobs)}
`;

export const passComment = ({ runUrl, at }) => `The scheduled run of ${frankfurtTime(at)} (Frankfurt) passed: ${redact(runUrl)}. Closing.`;

/** scheduled runs report; a dispatch only when it simulates a failure; push and workflow_run never */
export const shouldReport = (event, simulate) => event === 'schedule' || (event === 'workflow_dispatch' && simulate === true);

/** the open issue of a title (the oldest; pull requests and other labels left out), or null */
export function findOpenIssue(issues, title) {
  return (issues || [])
    .filter((i) => i.state === 'open' && !i.pull_request && i.title === title && (i.labels || []).some((l) => (l.name ?? l) === LABEL))
    .sort((a, b) => a.number - b.number)[0] || null;
}

/** what to do: create, comment (number), close (number) or none */
export function plan({ result, open }) {
  if (result === 'failure') return open ? { action: 'comment', number: open.number } : { action: 'create' };
  if (result === 'success' && open) return { action: 'close', number: open.number };
  return { action: 'none' };
}
