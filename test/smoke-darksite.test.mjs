import { test } from 'node:test';
import assert from 'node:assert/strict';
import { darksiteVerdicts } from '../tools/smoke/checks.mjs';

// order 83: the readiness check reads GET /api/darksite: off per brand, a copy per brand and language

const NOW = Date.parse('2027-01-05T09:00:00Z');
const copy = (brand, lang, min = 5) => ({ brand, lang, title: 'x', fetchedAt: new Date(NOW - min * 60000).toISOString(), bytes: 900 });
const status = (over = {}) => ({
  brands: { dbg: { on: false, source: null }, eurex: { on: false, source: null } },
  copies: [copy('dbg', 'de'), copy('dbg', 'en'), copy('eurex', 'en')],
  ...over,
});

test('darksiteVerdicts: both brands off and every copy fresh: all OK', () => {
  const v = darksiteVerdicts(status(), NOW);
  assert.deepEqual(v.map((x) => [x.name, x.status]), [
    ['Dark site off: dbg', 'OK'], ['Dark site off: eurex', 'OK'],
    ['Dark-site copy: dbg (de, en)', 'OK'], ['Dark-site copy: eurex (en)', 'OK'],
  ]);
});

test('darksiteVerdicts: a brand switched on is a FAIL naming the source; a missing copy FAIL; an old copy WARN', () => {
  const v = darksiteVerdicts(status({
    brands: { dbg: { on: true, source: 'sheet' }, eurex: { on: true, source: 'webhook', since: '2027-01-05T08:00:00Z' } },
    copies: [copy('dbg', 'de', 45), copy('eurex', 'en')],
  }), NOW);
  const by = Object.fromEntries(v.map((x) => [x.name, x]));
  assert.equal(by['Dark site off: dbg'].status, 'FAIL');
  assert.match(by['Dark site off: dbg'].detail, /on by the sheet/);
  assert.match(by['Dark site off: eurex'].detail, /on by the webhook since 2027-01-05T08:00:00Z/);
  assert.equal(by['Dark-site copy: dbg (de, en)'].status, 'FAIL');
  assert.match(by['Dark-site copy: dbg (de, en)'].detail, /missing: en/);
  assert.equal(by['Dark-site copy: eurex (en)'].status, 'OK');
  const old = darksiteVerdicts(status({ copies: [copy('dbg', 'de', 45), copy('dbg', 'en', 45), copy('eurex', 'en')] }), NOW);
  assert.equal(old.find((x) => x.name.startsWith('Dark-site copy: dbg')).status, 'WARN', 'older than 30 min: the cron is not refreshing');
});

test('darksiteVerdicts: no answer from the API is a FAIL for every line', () => {
  assert.ok(darksiteVerdicts(null, NOW).every((x) => x.status === 'FAIL'));
});
