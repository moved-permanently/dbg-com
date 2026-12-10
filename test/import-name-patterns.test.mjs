/* order 209: a plan of /import-plans may carry a file-name pattern (column "pattern"), such as
   sr<YYYYMMDD>.txt for a host print report: a dropped file whose name matches routes to that plan
   and gives the business date. Number routing (HHMMSS_<plan>_<name>.<ext>) stays and wins; a
   name two patterns match is refused as ambiguous. Pure parts and the routing in planForFile.
   Invented plan names (Testdaten). */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNamePattern, matchNamePattern, patternRoute,
} from '../tools/workers/dbg-edge/src/import/file-name.js';
import { planRows, planForFile } from '../tools/workers/dbg-edge/src/plans.js';

test('parseNamePattern: placeholders <YYYYMMDD>, <YYMMDD>, <HHMMSS> and *; at most one date; no path; empty is none', () => {
  assert.deepEqual(parseNamePattern('sr<YYYYMMDD>.txt'), { pattern: 'sr<YYYYMMDD>.txt' });
  assert.deepEqual(parseNamePattern('  rep_<YYMMDD>_<HHMMSS>.csv '), { pattern: 'rep_<YYMMDD>_<HHMMSS>.csv' });
  assert.deepEqual(parseNamePattern('daily*.txt'), { pattern: 'daily*.txt' });
  assert.deepEqual(parseNamePattern(''), {});
  assert.match(parseNamePattern('sr<DDMMYYYY>.txt').error, /<DDMMYYYY>/);
  assert.match(parseNamePattern('<YYYYMMDD>_<YYMMDD>.txt').error, /one date/);
  assert.match(parseNamePattern('in/sr<YYYYMMDD>.txt').error, /path/);
  assert.match(parseNamePattern('*').error, /literal/);
});

test('matchNamePattern: the whole name, letters in any case; the business date only when it is a real day', () => {
  assert.deepEqual(matchNamePattern('sr<YYYYMMDD>.txt', 'sr20261209.txt'), { date: '2026-12-09', time: null });
  assert.deepEqual(matchNamePattern('sr<YYYYMMDD>.txt', 'SR20261209.TXT'), { date: '2026-12-09', time: null });
  assert.equal(matchNamePattern('sr<YYYYMMDD>.txt', 'sr20261309.txt'), null, 'no month 13');
  assert.equal(matchNamePattern('sr<YYYYMMDD>.txt', 'sr20260230.txt'), null, 'no 30 February');
  assert.equal(matchNamePattern('sr<YYYYMMDD>.txt', 'sr20261209.txt.zip'), null);
  assert.equal(matchNamePattern('sr<YYYYMMDD>.txt', 'xsr20261209.txt'), null);
  assert.equal(matchNamePattern('sr<YYYYMMDD>.txt', 'sr2026129.txt'), null);
  assert.deepEqual(matchNamePattern('rep_<YYMMDD>_<HHMMSS>.csv', 'rep_261209_221503.csv'), { date: '2026-12-09', time: '22:15:03' });
  assert.equal(matchNamePattern('rep_<YYMMDD>_<HHMMSS>.csv', 'rep_261209_251503.csv'), null);
  assert.deepEqual(matchNamePattern('daily*.txt', 'daily-Testdaten.txt'), { date: null, time: null });
  assert.equal(matchNamePattern('sr.<YYYYMMDD>.txt', 'srx20261209.txt'), null, 'a dot is a dot');
  assert.equal(matchNamePattern('', 'sr20261209.txt'), null);
});

const plan = (number, pattern, extra = {}) => ({
  plan: `Testdaten ${number}`, number, feed: 'connector', pattern, error: null, ...extra,
});

test('patternRoute: one matching plan routes and gives the date; two are ambiguous; none is null; plans with an error or no pattern never match', () => {
  const plans = [plan(9620, 'sr<YYYYMMDD>.txt'), plan(9621, 'other<YYYYMMDD>.txt'), plan(9900, null)];
  const r = patternRoute(plans, 'sr20261209.txt');
  assert.equal(r.plan.number, 9620);
  assert.deepEqual(r.parts, {
    time: null, number: 9620, name: 'sr20261209', ext: 'txt', date: '2026-12-09', seq: null, pattern: 'sr<YYYYMMDD>.txt',
  });
  assert.equal(patternRoute(plans, 'unknown.txt'), null);
  const both = patternRoute([...plans, plan(9622, 'sr*.txt')], 'sr20261209.txt');
  assert.deepEqual(both.ambiguous, ['Testdaten 9620', 'Testdaten 9622']);
  assert.equal(patternRoute([plan(9620, 'sr<YYYYMMDD>.txt', { error: 'x' })], 'sr20261209.txt'), null);
});

const sheet = (rows) => ({ data: rows });
const ROW = {
  plan: 'Testdaten: Handelsmengen', number: '9620', connector: 'csv', target: 'noop', source: 'drop', every: '', active: 'yes', pattern: 'sr<YYYYMMDD>.txt',
};

test('planRows: the pattern column (order 209) is read and checked; a bad one makes the plan invalid', () => {
  const [p] = planRows(sheet([ROW]));
  assert.equal(p.pattern, 'sr<YYYYMMDD>.txt');
  assert.equal(p.error, null);
  assert.equal(p.everyMs, null, 'a drop-only plan has no schedule');
  const [bad] = planRows(sheet([{ ...ROW, pattern: 'sr<DD>.txt' }]));
  assert.match(bad.error, /pattern/);
  const [none] = planRows(sheet([{ ...ROW, pattern: '' }]));
  assert.equal(none.pattern, undefined);
});

test('planForFile: a name matching a pattern routes to its plan; number routing wins; two patterns are refused as ambiguous; no rule at all is refused naming both rules', async () => {
  let rows = [ROW, { ...ROW, plan: 'Testdaten: CSV', number: '9900', pattern: '' }];
  globalThis.fetch = async () => Response.json(sheet(rows));
  const r = await planForFile('sr20261209.txt', 1000);
  assert.equal(r.plan.number, 9620);
  assert.equal(r.parts.date, '2026-12-09');
  // number routing wins, even for a name a pattern could match too
  const n = await planForFile('221503_9900_sr20261209.txt', 1000);
  assert.equal(n.plan.number, 9900);
  await assert.rejects(planForFile('221503_9999_sr20261209.txt'), /no plan has the number 9999/);
  await assert.rejects(planForFile('sr20261232.txt'), (e) => e.code === 'bad-file-name' && /sr<YYYYMMDD>\.txt|pattern/.test(e.message));
  rows = [...rows, { ...ROW, plan: 'Testdaten: zweites Muster', number: '9621', pattern: 'sr*.txt' }];
  await assert.rejects(planForFile('sr20261209.txt'), (e) => e.code === 'ambiguous-file-name' && /9620/.test(e.message) && /9621/.test(e.message));
});
