#!/usr/bin/env node
/**
 * Modest load test of the product search (order 33): simulated people typing into the search
 * page at the same time, as the instrument-search block sends (debounced, see typedSends).
 * 10 people type their own words, 3 type the same popular word together; keys 200-500 ms apart,
 * 2-4 s of reading between words, for --seconds (default 120). Stops early when the database
 * answers busy or fails (8 errors within 10 s): we must not knock over our own D1.
 *
 * Usage: node tools/instruments/load-search.mjs [--host URL] [--seconds 120] [--client before|after]
 *          [--words before|after] [--out file.jsonl]
 *   --client before: what the block sent until order 33 (every prefix, no cancel)
 *   --client after: no single letters, the previous request cancelled by the next one
 */
import { appendFileSync } from 'node:fs';
import { serverTiming, percentile, typedSends } from './bench-lib.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const host = opt('host', 'https://deutsche-boerse.goeslive.today');
const seconds = Number(opt('seconds', 120));
const client = opt('client', 'after');
const out = opt('out', null);
const WORDS = {
  before: [
    ['allianz', 'turbo', 'turbo allianz', 'gold'], ['commerzbank', 'call', 'call commerzbank', 'silber'],
    ['infineon', 'put', 'put infineon', 'brent'], ['rheinmetall', 'faktor', 'faktor rheinmetall', 'nikkei'],
    ['zalando', 'bonus', 'bonus zalando', 'bitcoin'], ['vonovia', 'discount', 'discount vonovia', 'nasdaq'],
    ['airbus', 'express', 'express airbus', 'mdax'], ['nvidia', 'long', 'long nvidia', 'tecdax'],
    ['tesla', 'short', 'short tesla', 'stoxx'], ['bayer', 'aktienanleihe', 'aktienanleihe bayer', 'dow'],
  ],
  after: [
    ['adidas', 'turbo', 'turbo adidas', 'silber'], ['henkel', 'call', 'call henkel', 'gold'],
    ['merck', 'put', 'put merck', 'bitcoin'], ['symrise', 'faktor', 'faktor symrise', 'brent'],
    ['beiersdorf', 'bonus', 'bonus beiersdorf', 'nikkei'], ['continental', 'discount', 'discount continental', 'tecdax'],
    ['fresenius', 'express', 'express fresenius', 'nasdaq'], ['palantir', 'long', 'long palantir', 'mdax'],
    ['netflix', 'short', 'short netflix', 'dow'], ['volkswagen', 'aktienanleihe', 'aktienanleihe volkswagen', 'stoxx'],
  ],
};
const POPULAR = ['siemens', 'turbo siemens'];
const lists = WORDS[opt('words', client)] || WORDS.after;

// seeded random numbers, so before and after type with the same rhythm
let seed = 20261201;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const between = (a, b) => Math.round(a + rnd() * (b - a));
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const rows = [];
const errorsAt = [];
let stopped = false;
const started = Date.now();
const deadline = started + seconds * 1000;

function record(row) {
  rows.push(row);
  if (out) appendFileSync(out, `${JSON.stringify(row)}\n`);
  if (row.status >= 500 || row.status === 0) {
    errorsAt.push(Date.now());
    const recent = errorsAt.filter((t) => t > Date.now() - 10000);
    if (recent.length >= 8 && !stopped) {
      stopped = true;
      console.error(`stopping: ${recent.length} errors within 10 s`);
    }
  }
}

async function send(user, q, controller) {
  const url = `${host}/api/instruments/search?q=${encodeURIComponent(q)}&sort=relevance&limit=20&offset=0`;
  const t0 = performance.now();
  try {
    const res = await fetch(url, { signal: controller?.signal });
    await res.text();
    record({
      user, q, status: res.status, ms: Math.round(performance.now() - t0), at: Date.now() - started,
      timing: serverTiming(res.headers.get('server-timing')), cache: res.headers.get('x-search-cache'),
    });
  } catch (e) {
    if (e.name === 'AbortError') record({ user, q, status: -1, aborted: true, at: Date.now() - started });
    else record({ user, q, status: 0, error: e.message, at: Date.now() - started });
  }
}

async function person(user, words, { offset, gaps = () => between(200, 500) }) {
  await sleep(offset);
  const opts = client === 'before' ? { debounceMs: 400, minChars: 1 } : { debounceMs: 400, minChars: 2 };
  let i = 0;
  let current = null;
  const pending = [];
  while (!stopped && Date.now() < deadline) {
    const word = words[i % words.length];
    i += 1;
    const keyGaps = [...word].slice(1).map(() => gaps());
    const begin = Date.now();
    // eslint-disable-next-line no-restricted-syntax
    for (const { q, at } of typedSends(word, keyGaps, opts)) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(Math.max(0, begin + at - Date.now()));
      if (stopped) break;
      if (client === 'after' && current) current.abort();
      current = client === 'after' ? new AbortController() : null;
      pending.push(send(user, q, current));
    }
    // eslint-disable-next-line no-await-in-loop
    await sleep(between(2000, 4000));
  }
  await Promise.all(pending);
}

const people = lists.map((words, n) => person(`u${n + 1}`, words, { offset: between(0, 3000) }));
// the popular word: three people typing it together, keys 300 ms apart
[0, 120, 260].forEach((offset, n) => people.push(person(`p${n + 1}`, POPULAR, { offset: 1500 + offset, gaps: () => 300 })));
await Promise.all(people);

const done = rows.filter((r) => r.status > 0);
const ok = done.filter((r) => r.status === 200);
const byStatus = rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});
const db = ok.map((r) => (r.timing['stats-db'] || 0) + (r.timing['items-db'] || 0)).filter((v) => v > 0);
const ms = done.map((r) => r.ms);
const hits = ok.filter((r) => r.cache && r.cache !== 'miss').length;
console.log(JSON.stringify({
  client,
  seconds: Math.round((Date.now() - started) / 1000),
  stoppedEarly: stopped,
  sent: rows.length,
  aborted: rows.filter((r) => r.aborted).length,
  byStatus,
  errorRate: done.length ? Number(((done.length - ok.length) / done.length).toFixed(3)) : null,
  ms: { p50: percentile(ms, 50), p95: percentile(ms, 95), max: ms.length ? Math.max(...ms) : null },
  d1ms: { n: db.length, p50: percentile(db, 50), p95: percentile(db, 95), max: db.length ? Math.max(...db) : null },
  servedWithoutD1: hits,
}, null, 1));
