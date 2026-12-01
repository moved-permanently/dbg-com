#!/usr/bin/env node
/**
 * Instrument update volume (order 60): about 1,000 updates a day, processed within seconds, as
 * the tender names it for Eurex. Sends 1,000 updates of existing TEST-DATA instruments (QZ ISINs,
 * testData true; never one of the real rows) through POST /api/import/instruments, as the import
 * center does:
 *   A  two files of 500 rows (the API's cap), a new strike for every row, every tenth a maturity
 *      three months later;
 *   B  the same 1,000 rows as 20 files of 50 in a row (the "an update every few minutes" case),
 *      with a faulty file (one wrong ISIN check digit) after file 10, which must be refused whole
 *      and must not block file 11 and the rest.
 * Per file: accepted (the API's answer, client time), written (the API's parse + store steps)
 * and searchable (from sending until the public product search returns the new strike of the
 * file's last row). Then the import monitor (/api/import/runs) and the change log
 * (/api/import/audit). Nothing is restored: the rows stay test data with their new values.
 *
 *   DEMO_CHECK_IMPORT_TOKEN=… node tools/load/instrument-updates.mjs
 *   node tools/load/instrument-updates.mjs --dry-run      (reads and builds, sends nothing)
 *   options: --host https://deutsche-boerse.goeslive.today  --gap 0 (ms between files of B)
 *
 * The token comes from the environment only and is never printed. Node 22+ (it checks every file
 * with the Worker's own parser before sending it). Pure part: tools/load/updates.mjs.
 */
import { parseInstruments } from '../workers/dbg-edge/src/import/instruments.js';
import {
  testRows, updated, updateCsv, withBadCheckDigit, stats,
} from './updates.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const HOST = opt('host', 'https://deutsche-boerse.goeslive.today').replace(/\/$/, '');
const GAP = Number(opt('gap', 0));
const DRY = args.includes('--dry-run');
const TOKEN = process.env.DEMO_CHECK_IMPORT_TOKEN || '';
const ROWS = 1000;

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const ms = (n) => (n === null || n === undefined ? '-' : `${Math.round(n)} ms`);
const auth = { authorization: `Bearer ${TOKEN}` };

async function json(url, init = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60000), ...init });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

/** the current row of an ISIN in the public product search (ISIN searches are not cached) */
const current = async (isin) => (await json(`${HOST}/api/instruments/search?q=${isin}`)).body?.items?.[0] || null;

/** 1,000 test-data rows from the public search (word "turbo", knock-outs, 100 a page) */
async function collect() {
  const items = [];
  for (let offset = 0; testRows(items).length < ROWS && offset <= 9900; offset += 100) {
    // eslint-disable-next-line no-await-in-loop
    const { status, body } = await json(`${HOST}/api/instruments/search?q=turbo&type=Knock-out&limit=100&offset=${offset}`);
    if (status !== 200) throw new Error(`search answered ${status}`);
    items.push(...(body.items || []));
    // eslint-disable-next-line no-await-in-loop
    await sleep(300);
  }
  const rows = testRows(items).slice(0, ROWS);
  if (rows.length < ROWS) throw new Error(`only ${rows.length} test-data rows found`);
  return rows;
}

/** sends one file; resolves with its figures once the last row is searchable with its new strike */
async function send(label, rows, csv, { expectRefused = false } = {}) {
  // never send a broken file by mistake, and the faulty one must really be refused
  let problem = '';
  try {
    parseInstruments(csv);
  } catch (e) {
    problem = e.message;
  }
  if (Boolean(problem) !== expectRefused) throw new Error(`${label}: ${problem || 'the faulty file parses'}`);
  if (DRY) {
    console.log(`${label.padEnd(18)} dry run: ${rows.length} rows, ${csv.length} bytes, ${problem ? `refused: ${problem}` : 'valid'}`);
    return null;
  }
  const t0 = performance.now();
  const { status, body } = await json(`${HOST}/api/import/instruments`, {
    method: 'POST', headers: { ...auth, 'content-type': 'text/csv' }, body: csv,
  });
  const accepted = performance.now() - t0;
  if (expectRefused) {
    console.log(`${label.padEnd(18)} ${status} ${body?.error || ''}: ${body?.message || ''}  (${ms(accepted)})`);
    return { status, accepted, refused: status === 400 };
  }
  if (status !== 200 || !body?.ok) {
    console.log(`${label.padEnd(18)} ${status} ${body?.error || ''} ${body?.message || ''} after ${ms(accepted)}`);
    return { status, accepted, failed: true };
  }
  const step = (name) => body.steps.find((s) => s.step === name)?.ms ?? 0;
  const written = step('parse') + step('store');
  const last = rows[rows.length - 1];
  let searchable = null;
  for (let tries = 0; tries < 120; tries += 1) {
    // eslint-disable-next-line no-await-in-loop
    const now = await current(last.isin);
    if (now && now.strike === last.strike && now.testData === true) {
      searchable = performance.now() - t0;
      break;
    }
    // eslint-disable-next-line no-await-in-loop
    await sleep(250);
  }
  const verify = body.steps.find((s) => s.step === 'verify') || {};
  console.log(`${label.padEnd(18)} ${status} ${String(body.count).padStart(3)} rows (${body.updated} updated, ${body.inserted} new)  `
    + `accepted ${ms(accepted).padStart(8)}  written ${ms(written).padStart(8)}  searchable ${ms(searchable).padStart(8)}  `
    + `server ${ms(body.totalMs)} (parse ${step('parse')}, store ${step('store')}, verify ${step('verify')}; found ${verify.found}/${body.count})`);
  return {
    status, accepted, written, searchable, server: body.totalMs,
  };
}

const line = (name, list, key) => {
  const s = stats(list.filter(Boolean).map((r) => r[key]).filter((v) => v !== null && v !== undefined));
  return `  ${name.padEnd(11)} median ${ms(s.median).padStart(8)}  max ${ms(s.max).padStart(8)}  min ${ms(s.min).padStart(8)}  (${s.n} files)`;
};

function summary(title, results, wall) {
  console.log(`\n${title}: ${results.filter((r) => r && !r.failed && !r.refused).length} files, wall time ${ms(wall)}`);
  ['accepted', 'written', 'searchable', 'server'].forEach((k) => console.log(line(k, results.filter((r) => r && !r.refused), k)));
}

if (!DRY && !TOKEN) {
  console.log('Set DEMO_CHECK_IMPORT_TOKEN in the environment (ask Ben), or use --dry-run.');
  process.exit(2);
}
console.log(`Instrument update volume, ${new Date().toISOString()}, ${HOST}${DRY ? ' (dry run)' : ''}`);
const started = new Date();
const base = await collect();
console.log(`${base.length} test-data rows (QZ ISINs, testData true), e.g. ${base[0].isin} ${base[0].name} strike ${base[0].strike}\n`);

// A: two files of 500
const roundA = base.map((r, i) => updated(r, 1, i));
const tA = performance.now();
const resultsA = [];
for (let f = 0; f < 2; f += 1) {
  const rows = roundA.slice(f * 500, f * 500 + 500);
  // eslint-disable-next-line no-await-in-loop
  resultsA.push(await send(`A file ${f + 1}/2`, rows, updateCsv(rows)));
}
const wallA = performance.now() - tA;

// B: twenty files of 50 in a row, a faulty file after file 10
const roundB = base.map((r, i) => updated(r, 2, i));
const tB = performance.now();
const resultsB = [];
let refused = null;
for (let f = 0; f < 20; f += 1) {
  if (f === 10) {
    const rows = base.slice(500, 550).map((r, i) => updated(r, 3, 500 + i));
    // eslint-disable-next-line no-await-in-loop
    refused = await send('B faulty file', rows, withBadCheckDigit(updateCsv(rows), 24), { expectRefused: true });
    if (!DRY) {
      // eslint-disable-next-line no-await-in-loop
      const row = await current(base[500].isin);
      refused.untouched = row?.strike === roundA[500].strike;
      console.log(`${''.padEnd(18)} a row of the refused file still has its value from A (${row?.strike}): ${refused.untouched ? 'yes' : 'NO'}`);
    }
  }
  const rows = roundB.slice(f * 50, f * 50 + 50);
  // eslint-disable-next-line no-await-in-loop
  resultsB.push(await send(`B file ${String(f + 1).padStart(2)}/20`, rows, updateCsv(rows)));
  // eslint-disable-next-line no-await-in-loop
  if (GAP) await sleep(GAP);
}
const wallB = performance.now() - tB;

if (!DRY) {
  summary('A, 2 files of 500', resultsA, wallA);
  summary('B, 20 files of 50', resultsB, wallB);
  console.log(`\nFaulty file: ${refused?.status} (${refused?.refused ? 'refused' : 'NOT refused'}), its rows untouched: ${refused?.untouched ? 'yes' : 'NO'}, `
    + `the files after it: ${resultsB.slice(10).filter((r) => r && !r.failed).length} of 10 went through`);
  const { status: rs, body: runs } = await json(`${HOST}/api/import/runs`, { headers: auth });
  const mine = (runs?.items || []).filter((r) => r.feed === 'instruments' && r.at >= started.toISOString());
  console.log(`Import monitor (/api/import/runs, the latest 20): ${rs}, ${mine.length} of this run's 22 imports listed, by ${[...new Set(mine.map((r) => r.by))].join(', ') || '-'}`);
  const { status: as, body: audit } = await json(`${HOST}/api/import/audit?since=1h`, { headers: auth });
  const logged = (audit?.items || []).filter((i) => i.feed === 'instruments' || /instrument/i.test(i.path || ''));
  console.log(`Change log (/api/import/audit?since=1h): ${as}, ${logged.length} entries for these imports (it lists preview and publish events; instrument imports publish no page)`);
  const failed = [...resultsA, ...resultsB].filter((r) => r?.failed).length;
  process.exitCode = failed || !refused?.refused || !refused?.untouched ? 1 : 0;
}
