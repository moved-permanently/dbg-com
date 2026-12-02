/* order 135: failure alerts of the scheduled checks as one GitHub issue per workflow (tools/alerts) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  issueTitle, frankfurtTime, failingChecks, jobResults, redact, issueBody, failureComment, passComment,
  plan, findOpenIssue, shouldReport, LABEL, SIMULATED,
} from '../tools/alerts/alert-core.mjs';
import { report } from '../tools/alerts/report.mjs';

const AT = new Date('2026-12-02T13:17:00Z');
const RUN = 'https://github.com/moved-permanently/dbg-com/actions/runs/123';

test('issueTitle and frankfurtTime', () => {
  assert.equal(issueTitle('Demo readiness check'), 'Scheduled check failed: Demo readiness check');
  assert.equal(frankfurtTime(AT), '2 Dec 2026, 14:17 CET');
  assert.equal(frankfurtTime(new Date('2026-07-02T13:17:00Z')), '2 Jul 2026, 15:17 CEST');
  assert.equal(LABEL, 'monitoring');
});

test('failingChecks: readiness FAIL lines by name (no detail), content health checks with counts, API smoke requests', () => {
  const readiness = [
    'OK    Group home DE  (120 ms)  200',
    'FAIL  Docs: /api/docs is the README as HTML  (88 ms)  HTTP 500 from https://internal.example.net/x',
    'WARN  Eurex futures FESX quotes  (8016 ms)  stale',
    'FAIL  Search: a word  (10001 ms)',
    '',
    '98 checks: 96 OK, 0 WARN, 2 FAIL',
  ].join('\n');
  assert.deepEqual(failingChecks('readiness', readiness), ['Docs: /api/docs is the README as HTML', 'Search: a word']);
  const health = JSON.stringify({ counts: { status: 0, h1: 3, 'about-error': 0, 'www-media': 1, links: 2, lang: 0 }, broken: true });
  assert.deepEqual(failingChecks('health', health), ['h1 (3 pages)', 'www-media (1 page)', 'links (2 broken links)']);
  const smoke = JSON.stringify({ results: [{ what: 'GET /api/news?source=dbg-press', problems: [] }, { what: 'GET /api/status', problems: ['HTTP 500'] }, { what: 'GraphQL: structured blocks', problems: ['errors: x'] }] });
  assert.deepEqual(failingChecks('api-smoke', smoke), ['GET /api/status', 'GraphQL: structured blocks']);
  assert.deepEqual(failingChecks('health', null), ['the check did not finish (no report)']);
  assert.deepEqual(failingChecks('api-smoke', 'not json'), ['the check did not finish (no report)']);
  assert.deepEqual(failingChecks('readiness', 'crashed before the summary'), ['the check did not finish (no FAIL lines)']);
  const many = Array.from({ length: 30 }, (_, i) => `FAIL  Check ${i}  (1 ms)`).join('\n');
  const names = failingChecks('readiness', many);
  assert.equal(names.length, 21);
  assert.equal(names[20], '… and 10 more');
});

test('redact: no tokens, e-mail addresses or hosts other than the public ones', () => {
  assert.equal(redact('HTTP 500 from https://internal.example.net/x'), 'HTTP 500 from https://[host]/x');
  assert.equal(redact('see https://deutsche-boerse.goeslive.today/api/status'), 'see https://deutsche-boerse.goeslive.today/api/status');
  assert.equal(redact('github.com/moved-permanently/dbg-com and eurex.goeslive.today'), 'github.com/moved-permanently/dbg-com and eurex.goeslive.today');
  assert.equal(redact('ping admin.da.live or main--dbg-com--moved-permanently.aem.live'), 'ping [host] or [host]');
  assert.equal(redact('mail jane.doe@example.com'), 'mail [e-mail]');
  assert.equal(redact('token ghp_abcdefghijklmnopqrstuvwxyz0123456789AB here'), 'token [redacted] here');
  assert.equal(redact('Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc'), 'Bearer [redacted]');
  assert.equal(redact('/dbg-de/media/news-stories/explainers/dax-index-benchmark-und-barometer-148654'), '/dbg-de/media/news-stories/explainers/dax-index-benchmark-und-barometer-148654', 'a long page path is not a token');
  assert.equal(redact('Docs: /api/docs is the README as HTML'), 'Docs: /api/docs is the README as HTML');
});

test('jobResults: one result over the jobs, each failed job with its failing checks', () => {
  const needs = {
    health: { result: 'failure', outputs: { failing: JSON.stringify(['h1 (3 pages)']) } },
    'api-smoke': { result: 'success', outputs: { failing: '[]' } },
  };
  assert.deepEqual(jobResults(needs), { result: 'failure', jobs: [{ job: 'health', failing: ['h1 (3 pages)'] }] });
  assert.deepEqual(jobResults({ check: { result: 'success', outputs: {} } }), { result: 'success', jobs: [] });
  assert.deepEqual(jobResults({ check: { result: 'failure', outputs: {} } }), { result: 'failure', jobs: [{ job: 'check', failing: ['(no check names: see the run)'] }] }, 'a job that failed before it named anything');
  assert.deepEqual(jobResults({ check: { result: 'cancelled', outputs: {} } }).result, 'none');
  assert.deepEqual(jobResults({ check: { result: 'skipped' } }).result, 'none');
  assert.deepEqual(jobResults({ a: { result: 'success' }, b: { result: 'cancelled' } }).result, 'none', 'a cancelled job: nothing is known');
  assert.deepEqual(jobResults({}, { simulate: true }), { result: 'failure', jobs: [{ job: 'simulated', failing: [SIMULATED] }] });
  assert.deepEqual(jobResults({ check: { result: 'failure', outputs: { failing: '["x https://secret.example/y"]' } } }).jobs[0].failing, ['x https://[host]/y'], 'redacted');
});

test('issueBody, failureComment, passComment: the run, the time in Frankfurt, the failing checks by job', () => {
  const jobs = [{ job: 'health', failing: ['h1 (3 pages)', 'links (2 broken links)'] }, { job: 'api-smoke', failing: ['GET /api/status'] }];
  const body = issueBody({
    workflow: 'Nightly content health', runUrl: RUN, at: AT, jobs,
  });
  assert.match(body, /^The scheduled run of \*\*Nightly content health\*\* failed\./);
  assert.match(body, new RegExp(`- Run: ${RUN}`));
  assert.match(body, /- Time: 2 Dec 2026, 14:17 CET \(Frankfurt\)/);
  assert.match(body, /- health: h1 \(3 pages\); links \(2 broken links\)\n- api-smoke: GET \/api\/status/);
  assert.match(body, /closed with a comment when the next scheduled run of this workflow passes/);
  const again = failureComment({ runUrl: RUN, at: AT, jobs });
  assert.match(again, /^Failed again: 2 Dec 2026, 14:17 CET \(Frankfurt\)/);
  assert.match(again, new RegExp(RUN));
  assert.match(passComment({ runUrl: RUN, at: AT }), /^The scheduled run of 2 Dec 2026, 14:17 CET \(Frankfurt\) passed: .*actions\/runs\/123\. Closing\.$/);
  assert.doesNotMatch(body, /token|secret|@/i);
});

test('shouldReport: scheduled runs only, and a dispatch that simulates a failure', () => {
  assert.equal(shouldReport('schedule', false), true);
  assert.equal(shouldReport('workflow_dispatch', true), true);
  assert.equal(shouldReport('workflow_dispatch', false), false);
  assert.equal(shouldReport('push', true), false);
  assert.equal(shouldReport('workflow_run', false), false);
});

test('findOpenIssue and plan: one open issue per workflow; open, comment, close or nothing', () => {
  const title = issueTitle('Demo readiness check');
  const issues = [
    { number: 7, title, state: 'open', labels: [{ name: 'monitoring' }], pull_request: { url: 'x' } },
    { number: 8, title: 'Scheduled check failed: Nightly content health', state: 'open', labels: [{ name: 'monitoring' }] },
    { number: 9, title, state: 'open', labels: [{ name: 'monitoring' }] },
    { number: 10, title, state: 'open', labels: [{ name: 'monitoring' }] },
  ];
  assert.equal(findOpenIssue(issues, title).number, 9, 'not a pull request; the oldest of two');
  assert.equal(findOpenIssue(issues.slice(0, 2), title), null);
  assert.deepEqual(plan({ result: 'failure', open: null }), { action: 'create' });
  assert.deepEqual(plan({ result: 'failure', open: { number: 9 } }), { action: 'comment', number: 9 });
  assert.deepEqual(plan({ result: 'success', open: { number: 9 } }), { action: 'close', number: 9 });
  assert.deepEqual(plan({ result: 'success', open: null }), { action: 'none' });
  assert.deepEqual(plan({ result: 'none', open: { number: 9 } }), { action: 'none' });
});

/** a fake GitHub REST API: issues, labels, comments */
function fakeGithub({ issues = [], label = true } = {}) {
  const calls = [];
  const state = { issues: [...issues], comments: [], label };
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method, path: `${u.pathname}${u.search}`, body, auth: init.headers?.authorization });
    if (method === 'GET' && u.pathname.endsWith('/labels/monitoring')) return new Response('{}', { status: state.label ? 200 : 404 });
    if (method === 'POST' && u.pathname.endsWith('/labels')) { state.label = true; return Response.json({}, { status: 201 }); }
    if (method === 'GET' && u.pathname.endsWith('/issues')) return Response.json(state.issues.filter((i) => i.state === 'open'));
    if (method === 'POST' && u.pathname.endsWith('/issues')) {
      const issue = {
        number: 100 + state.issues.length, ...body, state: 'open', labels: body.labels.map((name) => ({ name })), html_url: 'https://github.com/x/1',
      };
      state.issues.push(issue);
      return Response.json(issue, { status: 201 });
    }
    if (method === 'POST' && u.pathname.endsWith('/comments')) { state.comments.push({ path: u.pathname, body: body.body }); return Response.json({}, { status: 201 }); }
    if (method === 'PATCH') {
      const n = Number(u.pathname.split('/').pop());
      Object.assign(state.issues.find((i) => i.number === n), body);
      return Response.json({});
    }
    return new Response('', { status: 404 });
  };
  return { fetchFn, calls, state };
}

const ENV = {
  GITHUB_TOKEN: 't0k3n', GITHUB_REPOSITORY: 'moved-permanently/dbg-com', GITHUB_SERVER_URL: 'https://github.com', GITHUB_RUN_ID: '123', GITHUB_WORKFLOW: 'Demo readiness check',
};

test('report: a failed scheduled run opens the issue (label made when missing); the next failure comments; a pass comments and closes', async () => {
  const gh = fakeGithub({ label: false });
  const needs = JSON.stringify({ check: { result: 'failure', outputs: { failing: '["Search: a word"]' } } });
  const first = await report({
    env: { ...ENV, GITHUB_EVENT_NAME: 'schedule', NEEDS: needs }, fetchFn: gh.fetchFn, now: AT, log: () => {},
  });
  assert.equal(first.action, 'create');
  const created = gh.state.issues[0];
  assert.deepEqual([created.title, created.labels.map((l) => l.name)], ['Scheduled check failed: Demo readiness check', ['monitoring']]);
  assert.match(created.body, /Search: a word/);
  assert.ok(gh.calls.every((c) => c.auth === 'Bearer t0k3n' && c.path.startsWith('/repos/moved-permanently/dbg-com/')));
  assert.ok(!JSON.stringify(gh.calls.map((c) => c.body)).includes('t0k3n'), 'the token is never in a body');
  const second = await report({
    env: { ...ENV, GITHUB_EVENT_NAME: 'schedule', NEEDS: needs }, fetchFn: gh.fetchFn, now: AT, log: () => {},
  });
  assert.deepEqual([second.action, gh.state.issues.length, gh.state.comments.length], ['comment', 1, 1]);
  const pass = await report({
    env: { ...ENV, GITHUB_EVENT_NAME: 'schedule', NEEDS: JSON.stringify({ check: { result: 'success', outputs: {} } }) }, fetchFn: gh.fetchFn, now: AT, log: () => {},
  });
  assert.equal(pass.action, 'close');
  assert.equal(gh.state.issues[0].state, 'closed');
  assert.match(gh.state.comments[1].body, /passed/);
});

test('report: a push or plain dispatch run does nothing; a dispatch with SIMULATE opens the real issue; a pass with no open issue does nothing', async () => {
  const gh = fakeGithub();
  const needs = JSON.stringify({ check: { result: 'failure', outputs: { failing: '["x"]' } } });
  const push = await report({
    env: { ...ENV, GITHUB_EVENT_NAME: 'workflow_run', NEEDS: needs }, fetchFn: gh.fetchFn, now: AT, log: () => {},
  });
  assert.deepEqual([push.action, gh.calls.length], ['none', 0]);
  const sim = await report({
    env: {
      ...ENV, GITHUB_EVENT_NAME: 'workflow_dispatch', SIMULATE: 'true', NEEDS: '{"check":{"result":"skipped","outputs":{}}}',
    },
    fetchFn: gh.fetchFn,
    now: AT,
    log: () => {},
  });
  assert.equal(sim.action, 'create');
  assert.match(gh.state.issues[0].body, /simulated failure/);
  const quiet = fakeGithub();
  const ok = await report({
    env: { ...ENV, GITHUB_EVENT_NAME: 'schedule', NEEDS: '{"check":{"result":"success"}}' }, fetchFn: quiet.fetchFn, now: AT, log: () => {},
  });
  assert.equal(ok.action, 'none');
  assert.ok(quiet.calls.every((c) => c.method === 'GET'), 'nothing written');
});

test('report: a GitHub error fails the step (so the run shows it) without printing the token', async () => {
  const logs = [];
  const fetchFn = async () => new Response('{"message":"Resource not accessible by integration"}', { status: 403 });
  await assert.rejects(report({
    env: { ...ENV, GITHUB_EVENT_NAME: 'schedule', NEEDS: '{"check":{"result":"failure"}}' }, fetchFn, now: AT, log: (m) => logs.push(m),
  }), /GitHub answered 403/);
  assert.ok(!logs.join().includes('t0k3n'));
});

test('the workflows: a report job on scheduled runs (and simulate_failure), issues: write on it only, the check jobs name their failures', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  ['.github/workflows/demo-check.yaml', '.github/workflows/nightly-health.yaml'].forEach((file) => {
    const y = read(file);
    assert.match(y, /workflow_dispatch:\n\s+inputs:\n\s+simulate_failure:\n[\s\S]*?type: boolean\n[\s\S]*?default: false/, file);
    assert.match(y, /^permissions:\n {2}contents: read$/m, `${file}: read-only by default`);
    const reportJob = y.slice(y.indexOf('\n  report:'));
    assert.match(reportJob, /permissions:\n\s+contents: read\n\s+issues: write/, `${file}: issues: write on the report job`);
    assert.equal((y.match(/issues: write/g) || []).length, 1, `${file}: only there`);
    assert.match(reportJob, /if: always\(\) && \(github\.event_name == 'schedule' \|\| inputs\.simulate_failure\)/);
    assert.match(reportJob, /GITHUB_TOKEN: \$\{\{ github\.token \}\}/);
    assert.match(reportJob, /NEEDS: \$\{\{ toJSON\(needs\) \}\}/);
    assert.match(reportJob, /node tools\/alerts\/report\.mjs/);
    assert.doesNotMatch(y, /secrets\./, `${file}: no secrets`);
    assert.match(y, /tools\/alerts\/failing\.mjs/);
    assert.match(y, /if: \$\{\{ !inputs\.simulate_failure/, `${file}: a simulation skips the checks`);
  });
});
