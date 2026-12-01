#!/usr/bin/env node
/**
 * First-request benchmark of the product search (/api/instruments/search), order 31.
 * Sends one request per search, spaced (default 4 s apart, never a burst: D1 answers
 * 'overloaded' to heavy queries in a row), and prints per search the time from outside, the
 * hit count and the Server-Timing parts; at the end p50 / p95 / max.
 *
 * Usage: node tools/instruments/bench-search.mjs [--host https://…] [--gap 4000] [--repeat]
 *          [--out file.jsonl] word ["two words" …]
 * Use words nobody has searched yet: a repeated search reads pages D1 already holds in memory.
 * --repeat asks every search a second time right after the first (warm time, for comparison).
 */
import { appendFileSync } from 'node:fs';
import { serverTiming, percentile } from './bench-lib.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const [, value] = args.splice(i, 2);
  return value;
};
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const host = opt('host', 'https://deutsche-boerse.goeslive.today');
const gap = Number(opt('gap', 4000));
const out = opt('out', null);
const repeat = flag('repeat');
const queries = args;
if (!queries.length) {
  console.error('usage: bench-search.mjs [--host URL] [--gap ms] [--repeat] [--out file] word …');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function once(q, round) {
  const url = `${host}/api/instruments/search?q=${encodeURIComponent(q)}`;
  const started = performance.now();
  const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  const body = await res.text();
  const ms = Math.round(performance.now() - started);
  let data = {};
  try { data = JSON.parse(body); } catch { /* not JSON */ }
  const row = {
    q, round, status: res.status, ms, total: data.total ?? null, estimated: data.estimated ?? null,
    capped: data.capped ?? null, timing: serverTiming(res.headers.get('server-timing')),
    first: data.items?.[0]?.isin ?? null,
  };
  if (out) appendFileSync(out, `${JSON.stringify(row)}\n`);
  return row;
}

const first = [];
for (const q of queries) {
  const row = await once(q, 1);
  first.push(row.ms);
  console.log(`${String(row.ms).padStart(5)} ms  ${String(row.status)}  ${q.padEnd(24)} ${String(row.total).padStart(8)}${row.capped ? '+' : ''}  ${JSON.stringify(row.timing)}`);
  if (repeat) {
    await sleep(gap);
    const again = await once(q, 2);
    console.log(`${String(again.ms).padStart(5)} ms  ${String(again.status)}  ${q.padEnd(24)} (again)   ${JSON.stringify(again.timing)}`);
  }
  await sleep(gap);
}
console.log(`first requests: n=${first.length} p50 ${percentile(first, 50)} ms, p95 ${percentile(first, 95)} ms, max ${Math.max(...first)} ms`);
