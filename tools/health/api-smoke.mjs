#!/usr/bin/env node
/**
 * Nightly API smoke test (order 125, workflow "Nightly content health", job api-smoke): every GET
 * example address of the live /api/openapi.json (the same the API page /dbg-en/demo/api links)
 * and the GraphQL examples of that page, one request at a time and --gap ms apart (1,500), each
 * answer checked for HTTP 200 and its documented shape (api-smoke-core.mjs). Polite to www: the
 * examples are the documented addresses as they are (the news ones read the Worker's news cache
 * and the 10-minute upstream cache), nothing forces a fresh read. Exit code 1 when one fails.
 *   node tools/health/api-smoke.mjs [--base https://deutsche-boerse.goeslive.today] [--gap 1500]
 *     [--report api-smoke-report.json]
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import {
  smokePlan, graphqlQueries, answerProblems, graphqlProblems, exampleFromList,
} from './api-smoke-core.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const BASE = opt('base', 'https://deutsche-boerse.goeslive.today').replace(/\/$/, '');
const GAP = Number(opt('gap', 1500));
const REPORT = opt('report', null);
const PAGE = '/dbg-en/demo/api';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const UA = { 'user-agent': 'dbg-showcase-api-smoke/1 (nightly, one request at a time)' };

async function call(url, init = {}) {
  const started = Date.now();
  try {
    const res = await fetch(url, { ...init, headers: { ...UA, ...init.headers }, signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    return {
      status: res.status, type: res.headers.get('content-type') || '', text, ms: Date.now() - started, rate: res.headers.get('x-rate-limit'),
    };
  } catch (e) {
    return {
      status: 0, type: '', text: '', ms: Date.now() - started, error: e.message,
    };
  }
}

const results = [];
const spec = await call(`${BASE}/api/openapi.json`);
if (spec.status !== 200) {
  console.error(`The description did not load: HTTP ${spec.status} ${spec.error || ''}`);
  process.exit(1);
}
const openapi = JSON.parse(spec.text);
const plan = smokePlan(openapi);

const lists = new Map(); // a list's path -> its parsed answer (order 204, x-example-from)
const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
for (const entry of plan) {
  let { url } = entry;
  if (entry.from) {
    if (!lists.has(entry.from.path)) {
      await sleep(GAP); // eslint-disable-line no-await-in-loop
      const list = await call(`${BASE}${entry.from.path}`); // eslint-disable-line no-await-in-loop
      lists.set(entry.from.path, list.status === 200 ? parsed(list.text) : null);
    }
    url = exampleFromList(entry, lists.get(entry.from.path));
    if (!url) {
      const problems = [`no ${entry.from.pick} in GET ${entry.from.path}`];
      results.push({
        what: `GET ${entry.path}`, status: 0, ms: 0, problems,
      });
      console.log(`FAIL   0     0 ms  GET ${entry.path}  ${problems[0]}`);
      continue; // eslint-disable-line no-continue
    }
  }
  await sleep(GAP); // eslint-disable-line no-await-in-loop
  const answer = await call(`${BASE}${url}`); // eslint-disable-line no-await-in-loop
  if (answer.status === 200 && plan.some((p) => p.from?.path === entry.path)) lists.set(entry.path, parsed(answer.text));
  const problems = answer.status ? answerProblems(openapi, entry, answer) : [`no answer: ${answer.error}`];
  results.push({
    what: `GET ${url}`, status: answer.status, ms: answer.ms, problems,
  });
  console.log(`${problems.length ? 'FAIL' : 'OK  '} ${answer.status} ${String(answer.ms).padStart(5)} ms  GET ${url}${problems.length ? `  ${problems.join('; ')}` : ''}`);
}

await sleep(GAP);
const page = await call(`${BASE}${PAGE}.plain.html`);
const queries = page.status === 200 ? graphqlQueries(page.text) : [];
if (!queries.length) {
  results.push({
    what: `the GraphQL examples of ${PAGE}`, status: page.status, ms: page.ms, problems: ['no graphql-example queries on the page'],
  });
}
for (const q of queries) {
  await sleep(GAP); // eslint-disable-line no-await-in-loop
  const answer = await call(`${BASE}/api/graphql`, { // eslint-disable-line no-await-in-loop
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q.query }),
  });
  let body = null;
  try {
    body = JSON.parse(answer.text);
  } catch { /* not JSON */ }
  const problems = answer.status ? graphqlProblems({ status: answer.status, body }) : [`no answer: ${answer.error}`];
  results.push({
    what: `GraphQL: ${q.title}`, status: answer.status, ms: answer.ms, problems, cost: answer.rate,
  });
  console.log(`${problems.length ? 'FAIL' : 'OK  '} ${answer.status} ${String(answer.ms).padStart(5)} ms  GraphQL ${q.title} (${answer.rate || 'no x-rate-limit'})${problems.length ? `  ${problems.join('; ')}` : ''}`);
}

const failed = results.filter((r) => r.problems.length);
const summary = [
  `## API smoke test (${BASE})`,
  '',
  `${results.length} requests, ${failed.length} failed; the description version ${openapi.info?.version}, ${plan.length} GET examples and ${queries.length} GraphQL examples of ${PAGE}, ${GAP} ms apart.`,
  '',
  '| | Request | HTTP | ms | Problems |',
  '|---|---|---|---|---|',
  ...results.map((r) => `| ${r.problems.length ? 'FAIL' : 'OK'} | \`${r.what.replace(/\|/g, '\\|')}\` | ${r.status} | ${r.ms} | ${r.problems.join('; ').replace(/\|/g, '\\|')} |`),
  '',
].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
if (REPORT) {
  writeFileSync(REPORT, JSON.stringify({
    base: BASE, at: new Date().toISOString(), version: openapi.info?.version, results,
  }, null, 2));
}
console.log(`\n${results.length} requests: ${results.length - failed.length} OK, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
