#!/usr/bin/env node
/**
 * The status watch (order 141, workflow "Status watch"): reads /api/status of the group host once
 * and fails when a probe failed in two consecutive runs (status-watch-core.mjs). Writes
 * status-watch.json ({ failing: [...] }) for the report job's names; exit 1 when anything fails.
 *   node tools/alerts/status-watch.mjs [--host https://deutsche-boerse.goeslive.today]
 */
import { writeFileSync } from 'node:fs';
import { twiceFailed } from './status-watch-core.mjs';

const args = process.argv.slice(2);
const host = (args[args.indexOf('--host') + 1] && args.includes('--host') ? args[args.indexOf('--host') + 1] : 'https://deutsche-boerse.goeslive.today').replace(/\/$/, '');
let body = null;
try {
  const res = await fetch(`${host}/api/status`, { headers: { 'user-agent': 'dbg-status-watch (GitHub Actions, order 141)', accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  body = res.ok ? await res.json() : null;
  if (!res.ok) console.log(`/api/status answered ${res.status}`);
} catch (e) {
  console.log(`/api/status: ${e.message}`);
}
const failing = twiceFailed(body);
writeFileSync('status-watch.json', `${JSON.stringify({ at: new Date().toISOString(), failing }, null, 2)}\n`);
if (body?.checks) body.checks.forEach((c) => console.log(`${c.up === false ? 'DOWN' : 'up  '}  ${c.name}  ${(c.recentRuns || []).map((ok) => (ok ? '.' : 'x')).join('')}`));
console.log(failing.length ? `\nFailing:\n${failing.map((f) => `  ${f}`).join('\n')}` : '\nNo probe failed twice in a row in the last half hour.');
if (process.env.GITHUB_STEP_SUMMARY) {
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, `## Status watch\n\n${failing.length ? failing.map((f) => `- ${f}`).join('\n') : 'No probe failed twice in a row in the last half hour.'}\n`, { flag: 'a' });
}
process.exit(failing.length ? 1 : 0);
