/* order 145: which commit the Worker is running: the Deploy dbg-edge workflow passes the commit, its run and the deploy time as wrangler vars; /api/version, the x-showcase-version header, the status board and the readiness check after each deploy show it */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { versionOf, versionHeader } from '../tools/workers/dbg-edge/src/version.js';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { EXPOSED } from '../tools/workers/dbg-edge/src/api/conditional.js';
import { versionText } from '../blocks/status-board/status-core.js';
import { versionVerdict } from '../tools/smoke/checks.mjs';

const SHA = 'de07b30a1b2c3d4e5f60718293a4b5c6d7e8f901';
const ENV = { GIT_SHA: SHA, DEPLOY_RUN_ID: '46830000001', DEPLOYED_AT: '1796202120' };
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('versionOf: the commit, its short form and link, the run and its link, the deploy time; nulls without the vars or with a value that is no commit', () => {
  assert.deepEqual(versionOf(ENV), {
    commit: SHA,
    shortCommit: 'de07b30',
    commitUrl: `https://github.com/moved-permanently/dbg-com/commit/${SHA}`,
    runId: '46830000001',
    runUrl: 'https://github.com/moved-permanently/dbg-com/actions/runs/46830000001',
    deployedAt: '2026-12-02T10:22:00.000Z',
  });
  const none = {
    commit: null, shortCommit: null, commitUrl: null, runId: null, runUrl: null, deployedAt: null,
  };
  assert.deepEqual(versionOf({}), none);
  assert.deepEqual(versionOf({ GIT_SHA: 'main', DEPLOY_RUN_ID: '12; rm', DEPLOYED_AT: 'soon' }), none);
});

test('versionHeader: short commit, run and deploy time on one line; unknown without them', () => {
  assert.equal(versionHeader(versionOf(ENV)), 'de07b30 run 46830000001 2026-12-02T10:22:00.000Z');
  assert.equal(versionHeader(versionOf({})), 'unknown');
});

const get = (path, env = ENV) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`), { ORIGINS, ...env }, { waitUntil: () => {} });

test('GET /api/version: JSON, never cached, on both hosts; the x-showcase-version header on every API answer (also errors), exposed to browsers, not on pages', async () => {
  const res = await get('/api/version');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.equal(body.commit, SHA);
  assert.equal(body.deployedAt, '2026-12-02T10:22:00.000Z');
  assert.equal(res.headers.get('x-showcase-version'), 'de07b30 run 46830000001 2026-12-02T10:22:00.000Z');
  const eurex = await worker.fetch(new Request('https://eurex.goeslive.today/api/version'), { ORIGINS, ...ENV }, { waitUntil: () => {} });
  assert.equal((await eurex.json()).shortCommit, 'de07b30');
  const missing = await get('/api/nothing-here');
  assert.equal(missing.headers.get('x-showcase-version'), 'de07b30 run 46830000001 2026-12-02T10:22:00.000Z');
  assert.equal((await get('/api/version', {})).headers.get('x-showcase-version'), 'unknown');
  assert.match(EXPOSED, /x-showcase-version/);
  globalThis.fetch = async () => new Response('<html><head></head><body><main></main></body></html>', { headers: { 'content-type': 'text/html' } });
  assert.equal((await get('/dbg-de')).headers.get('x-showcase-version'), null, 'pages: no');
});

test('OpenAPI and the public routes', () => {
  assert.ok(PUBLIC_ROUTES.includes('GET /api/version'));
  assert.ok(OPENAPI.paths['/api/version'].get.responses[200].content['application/json'].schema.$ref.endsWith('/Version'));
  assert.deepEqual(Object.keys(OPENAPI.components.schemas.Version.properties).sort(), ['commit', 'commitUrl', 'deployedAt', 'runId', 'runUrl', 'shortCommit']);
});

test('versionText (status board): the running commit and when it was deployed, in the page language', () => {
  assert.equal(versionText(versionOf(ENV), 'en'), 'Running commit de07b30, deployed 2 Dec, 11:22 (run 46830000001)');
  assert.equal(versionText(versionOf(ENV), 'de'), 'Läuft mit Commit de07b30, ausgeliefert am 02.12., 11:22 (Lauf 46830000001)');
  assert.equal(versionText(versionOf({}), 'en'), 'Running version unknown');
  assert.equal(versionText(null, 'de'), 'Laufende Version unbekannt');
});

test('versionVerdict (readiness): the commit that triggered the check, a newer deploy, or a deploy that did not go out', () => {
  const body = versionOf(ENV);
  assert.equal(versionVerdict(body).status, 'OK', 'by hand or scheduled: no commit to expect');
  assert.match(versionVerdict(body).detail, /^serving de07b30, deployed 2026-12-02T10:22:00\.000Z \(run 46830000001\)$/);
  assert.deepEqual(versionVerdict(body, { expected: SHA, finishedAt: '2026-12-02T10:23:30Z' }), { status: 'OK', detail: 'serving de07b30, the commit of this deploy (run 46830000001)' });
  const other = 'aa7e9270000000000000000000000000000000aa';
  assert.equal(versionVerdict(body, { expected: other, finishedAt: '2026-12-02T10:20:00Z' }).status, 'WARN', 'a newer deploy is serving');
  const failed = versionVerdict(body, { expected: other, finishedAt: '2026-12-02T10:30:00Z' });
  assert.deepEqual(failed, { status: 'FAIL', detail: 'serving de07b30 (deployed 2026-12-02T10:22:00.000Z), not aa7e927 of this deploy: it did not go out' });
  assert.equal(versionVerdict(versionOf({}), { expected: SHA }).status, 'FAIL');
  assert.equal(versionVerdict(null).status, 'FAIL');
});

test('the workflows: the deploy passes the commit, run and time as wrangler vars; the readiness check after it expects that commit', () => {
  const deploy = readFileSync(new URL('../.github/workflows/deploy-dbg-edge.yaml', import.meta.url), 'utf8');
  assert.match(deploy, /wrangler@[\d.]+ deploy --var "GIT_SHA:\$\{\{ github\.sha \}\}" --var "DEPLOY_RUN_ID:\$\{\{ github\.run_id \}\}" --var "DEPLOYED_AT:\$\(date -u \+%s\)"/);
  assert.doesNotMatch(deploy, /secrets\.GIT|secrets\.DEPLOY/);
  const check = readFileSync(new URL('../.github/workflows/demo-check.yaml', import.meta.url), 'utf8');
  assert.match(check, /DEMO_CHECK_EXPECT_COMMIT: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/);
  assert.match(check, /DEMO_CHECK_DEPLOY_FINISHED: \$\{\{ github\.event\.workflow_run\.updated_at \}\}/);
});
