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

test('typedSends: what a debounced search field sends while someone types', async () => {
  const { typedSends } = await import('../tools/instruments/bench-lib.mjs');
  // keys 150 ms apart: only the whole word, 400 ms after the last key
  assert.deepEqual(typedSends('dax', [150, 150], { debounceMs: 400 }), [{ q: 'dax', at: 700 }]);
  // a pause longer than the debounce sends the prefix typed so far
  assert.deepEqual(typedSends('dax', [450, 150], { debounceMs: 400 }), [{ q: 'd', at: 400 }, { q: 'dax', at: 1000 }]);
  // with minChars 2 a single letter is never sent
  assert.deepEqual(typedSends('dax', [450, 450], { debounceMs: 400, minChars: 2 }), [{ q: 'da', at: 850 }, { q: 'dax', at: 1300 }]);
  // without a debounce, one request per key
  assert.deepEqual(typedSends('ab', [200], { debounceMs: 0 }).map((s) => s.q), ['a', 'ab']);
});
