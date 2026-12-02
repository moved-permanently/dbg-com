/**
 * Which commit the Worker is running (order 145). The Deploy dbg-edge workflow passes, at deploy,
 * the commit (GIT_SHA, github.sha), its run (DEPLOY_RUN_ID, github.run_id) and the deploy time
 * (DEPLOYED_AT, Unix seconds) as wrangler vars (`wrangler deploy --var …`); no secrets. Served at
 * GET /api/version (never cached) and as the x-showcase-version header on every API answer.
 * A value that is not what it should be (a commit is 40 hex characters) counts as missing.
 * Tests: test/dbg-edge-version.test.mjs.
 */

const REPO = 'https://github.com/moved-permanently/dbg-com';

/** { commit, shortCommit, commitUrl, runId, runUrl, deployedAt } (nulls where unknown) */
export function versionOf(env = {}) {
  const commit = /^[0-9a-f]{40}$/.test(String(env.GIT_SHA || '')) ? env.GIT_SHA : null;
  const runId = /^\d{1,20}$/.test(String(env.DEPLOY_RUN_ID || '')) ? String(env.DEPLOY_RUN_ID) : null;
  const seconds = /^\d{9,11}$/.test(String(env.DEPLOYED_AT || '')) ? Number(env.DEPLOYED_AT) : null;
  return {
    commit,
    shortCommit: commit ? commit.slice(0, 7) : null,
    commitUrl: commit ? `${REPO}/commit/${commit}` : null,
    runId,
    runUrl: runId ? `${REPO}/actions/runs/${runId}` : null,
    deployedAt: seconds ? new Date(seconds * 1000).toISOString() : null,
  };
}

/** the x-showcase-version header: "<short commit> run <run id> <deploy time>", or unknown */
export function versionHeader(v) {
  if (!v?.commit) return 'unknown';
  return [v.shortCommit, v.runId ? `run ${v.runId}` : null, v.deployedAt].filter(Boolean).join(' ');
}
