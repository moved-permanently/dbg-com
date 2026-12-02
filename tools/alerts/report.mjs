#!/usr/bin/env node
/**
 * The report job of a scheduled check (order 135): opens, comments on or closes the issue
 * "Scheduled check failed: <workflow>" (label monitoring) in this repository, through the GitHub
 * REST API with the run's own token (GITHUB_TOKEN, permissions issues: write on this job only).
 * The logic is in alert-core.mjs. Environment, as the workflow sets it:
 *   GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_RUN_ID, GITHUB_WORKFLOW,
 *   GITHUB_EVENT_NAME (set by Actions), NEEDS (toJSON(needs)), SIMULATE ('true' for a test run)
 * The token is only ever sent in the Authorization header, never printed.
 */
import { pathToFileURL } from 'node:url';
import {
  LABEL, issueTitle, jobResults, issueBody, failureComment, passComment, plan, findOpenIssue, shouldReport,
} from './alert-core.mjs';

export async function report({
  env, fetchFn = fetch, now = new Date(), log = console.log,
}) {
  const event = env.GITHUB_EVENT_NAME;
  const simulate = env.SIMULATE === 'true';
  if (!shouldReport(event, simulate)) {
    log(`A ${event} run: nothing to report (scheduled runs only, or a dispatch with simulate_failure).`);
    return { action: 'none' };
  }
  let needs = {};
  try {
    needs = JSON.parse(env.NEEDS || '{}');
  } catch { /* nothing known */ }
  const { result, jobs } = jobResults(needs, { simulate });
  const workflow = env.GITHUB_WORKFLOW;
  const runUrl = `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
  const base = `${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${env.GITHUB_REPOSITORY}`;
  const api = async (method, path, body, { allow404 = false } = {}) => {
    const res = await fetchFn(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'dbg-com-alerts',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok && !(allow404 && res.status === 404)) throw new Error(`GitHub answered ${res.status} to ${method} ${path}`);
    return res;
  };

  const title = issueTitle(workflow);
  const open = findOpenIssue(await (await api('GET', `/issues?state=open&labels=${LABEL}&per_page=100`)).json(), title);
  const step = plan({ result, open });
  if (step.action === 'create') {
    const label = await api('GET', `/labels/${LABEL}`, null, { allow404: true });
    if (label.status === 404) {
      await api('POST', '/labels', { name: LABEL, color: 'd93f0b', description: 'A scheduled check failed (tools/alerts)' });
    }
    const issue = await (await api('POST', '/issues', {
      title, body: issueBody({ workflow, runUrl, at: now, jobs }), labels: [LABEL],
    })).json();
    log(`Opened #${issue.number}: ${title}`);
    return { ...step, number: issue.number };
  }
  if (step.action === 'comment') {
    await api('POST', `/issues/${step.number}/comments`, { body: failureComment({ runUrl, at: now, jobs }) });
    log(`Commented on #${step.number}: failed again`);
  } else if (step.action === 'close') {
    await api('POST', `/issues/${step.number}/comments`, { body: passComment({ runUrl, at: now }) });
    await api('PATCH', `/issues/${step.number}`, { state: 'closed', state_reason: 'completed' });
    log(`Closed #${step.number}: the scheduled run passed`);
  } else {
    log(`Result ${result}, ${open ? `#${open.number} open` : 'no open issue'}: nothing to do.`);
  }
  return step;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  report({ env: process.env }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
