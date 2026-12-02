/* order 144: the readiness line for /api/changes accepts the cron's ready copy (order 142) as the fast answer: x-changes-age present and within the limit */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changesCacheVerdict, changesAge } from '../tools/smoke/checks.mjs';

const h = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });

test('changesAge: the x-changes-age header as seconds, or null without one', () => {
  assert.equal(changesAge(h({ 'x-changes-age': '42' })), 42);
  assert.equal(changesAge(h({ 'x-changes-age': '0' })), 0);
  assert.equal(changesAge(h({})), null);
  assert.equal(changesAge(h({ 'x-changes-age': 'soon' })), null);
});

test('changesCacheVerdict: the second answer from the copy is OK at any duration, while its age is within the limit', () => {
  const first = { tookMs: 3571, colo: 'MSP', age: 40 };
  assert.deepEqual(changesCacheVerdict(first, { tookMs: 318, colo: 'MSP', age: 43 }), {
    status: 'OK', detail: 'first 3571 ms, second 318 ms (MSP, from the cron\'s copy, 43 s old)',
  });
  assert.equal(changesCacheVerdict(first, { tookMs: 318, colo: 'MSP', age: 181 }).status, 'FAIL', 'older than the limit of 180 s');
  assert.equal(changesCacheVerdict(first, { tookMs: 318, colo: 'MSP', age: 181 }, 250, 300).status, 'OK', 'a wider limit');
});

test('changesCacheVerdict: without the copy (age 0, a live read, or no header) as before: fast from the cache, else another location WARN, else FAIL', () => {
  assert.equal(changesCacheVerdict({ tookMs: 900, colo: 'FRA', age: 0 }, { tookMs: 120, colo: 'FRA', age: 0 }).status, 'OK');
  assert.match(changesCacheVerdict({ tookMs: 900, colo: 'FRA', age: 0 }, { tookMs: 120, colo: 'FRA', age: 0 }).detail, /from the cache/);
  assert.equal(changesCacheVerdict({ tookMs: 900, colo: 'FRA' }, { tookMs: 700, colo: 'AMS' }).status, 'WARN');
  assert.match(changesCacheVerdict({ tookMs: 900, colo: 'FRA', age: 0 }, { tookMs: 700, colo: 'FRA', age: 0 }).detail, /not from the cache or the copy/);
});
