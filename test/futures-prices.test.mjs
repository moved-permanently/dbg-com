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

test('price decimals per product: FGBL at least two, FDAX and FESX from their values', async () => {
  const { productDecimals } = await import('../scripts/market.js');
  const fgbl = fixture('eurex-futures-FGBL-live.json');
  const prices = fgbl.expiries.flatMap((e) => [e.bid, e.ask, e.last, e.settlement]);
  assert.equal(productDecimals('FGBL', prices), 2);
  assert.equal(productDecimals('FGBL', [123.2, 123.1, 122.5]), 2, 'trailing zeros dropped by JSON still give two');
  assert.equal(productDecimals('fgbl', [123]), 2, 'case-insensitive');
  assert.equal(productDecimals('FGBL', fgbl.expiries.map((e) => e.change)), 2);
  const fdax = fixture('eurex-futures-FDAX-live.json');
  assert.equal(productDecimals('FDAX', fdax.expiries.flatMap((e) => [e.bid, e.ask, e.last, e.settlement])), 0, 'FDAX prices unchanged');
  assert.equal(productDecimals('FDAX', fdax.expiries.map((e) => e.change)), 1, 'FDAX changes unchanged');
  assert.equal(productDecimals('FESX', [6115, 6116]), 0);
  assert.equal(productDecimals(undefined, [1.5]), 1);
});

test('order 209: figuresNote names the report and its business date when volume, open interest and trades come from it; nothing for www\'s; Testdaten marked', async () => {
  const { figuresNote } = await import('../scripts/market.js');
  const report = {
    source: 'report', date: '2026-12-09', file: 'sr20261209.txt', testdata: false,
  };
  assert.equal(figuresNote(report, 'en'), 'Volume, open interest and trades: Eurex report for the business date 9 Dec 2026');
  assert.equal(figuresNote(report, 'de'), 'Volumen, Open Interest und Abschlüsse: Eurex-Bericht für den Handelstag 09.12.2026');
  assert.match(figuresNote({ ...report, testdata: true }, 'en'), /\(Testdaten\)$/);
  assert.equal(figuresNote({ source: 'www' }, 'en'), '');
  assert.equal(figuresNote(undefined, 'en'), '');
});
