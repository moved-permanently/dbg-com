import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decimalsFor } from '../scripts/market.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url)));

test('FDAX quotes in whole points show no decimals', () => {
  const { expiries } = fixture('eurex-futures-FDAX.json');
  const prices = expiries.flatMap((e) => [e.bid, e.ask, e.last, e.settlement]);
  assert.equal(decimalsFor(prices), 0);
});

test('prices with decimals use the most decimals present, at most four', () => {
  assert.equal(decimalsFor([128.45, 128.5, null]), 2);
  assert.equal(decimalsFor([1.08125]), 4);
  assert.equal(decimalsFor([5012.5, 5013]), 1);
  assert.equal(decimalsFor([]), 0);
  assert.equal(decimalsFor([null, undefined]), 0);
});

test('live FDAX answer: prices in whole points, changes rounded to 0.1', () => {
  const { expiries, meta } = fixture('eurex-futures-FDAX-live.json');
  const prices = expiries.flatMap((e) => [e.bid, e.ask, e.last, e.settlement]);
  assert.equal(decimalsFor(prices), 0);
  assert.equal(decimalsFor(expiries.map((e) => e.change)), 1);
  assert.equal(meta.delayMinutes, 15);
});
