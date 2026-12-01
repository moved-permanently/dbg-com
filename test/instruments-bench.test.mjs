import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverTiming, percentile } from '../tools/instruments/bench-lib.mjs';

test('serverTiming reads the parts and their durations', () => {
  assert.deepEqual(serverTiming('count;dur=812.4, items;dur=40, stats;desc="facets";dur=301'), { count: 812.4, items: 40, stats: 301 });
  assert.deepEqual(serverTiming('cache;desc=hit'), { cache: null });
  assert.deepEqual(serverTiming(null), {});
  assert.deepEqual(serverTiming(''), {});
});

test('percentile: nearest rank', () => {
  const v = [400, 100, 300, 200, 500, 600, 700, 800, 900, 1000];
  assert.equal(percentile(v, 50), 500);
  assert.equal(percentile(v, 95), 1000);
  assert.equal(percentile(v, 90), 900);
  assert.equal(percentile([250], 95), 250);
  assert.equal(percentile([], 95), null);
});
