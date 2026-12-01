import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartNumber, chartLocale } from '../blocks/chart/chart.js';

test('chartNumber on German pages: "," is the decimal mark, "." groups thousands', () => {
  assert.equal(chartNumber('90,5%', 'de'), 90.5);
  assert.equal(chartNumber('1.234,5', 'de'), 1234.5);
  assert.equal(chartNumber('765', 'de'), 765);
  assert.equal(chartNumber('6,5 Mrd. €', 'de'), 6.5);
});

test('chartNumber on English pages: "." is the decimal mark, "," groups thousands', () => {
  assert.equal(chartNumber('90.5', 'en'), 90.5);
  assert.equal(chartNumber('90.5%', 'en'), 90.5);
  assert.equal(chartNumber('1,234.5', 'en'), 1234.5);
  assert.equal(chartNumber('90%', 'en'), 90);
  assert.equal(chartNumber('€6.5bn', 'en'), 6.5);
});

test('chartNumber: no number is 0; an unknown language reads as German (the site default)', () => {
  assert.equal(chartNumber('', 'en'), 0);
  assert.equal(chartNumber('n/a', 'de'), 0);
  assert.equal(chartNumber(undefined, 'de'), 0);
  assert.equal(chartNumber('90,5', ''), 90.5);
});

test('chartLocale: axis labels in the page language', () => {
  assert.equal(chartLocale('en'), 'en-GB');
  assert.equal(chartLocale('de'), 'de-DE');
  assert.equal(chartLocale(''), 'de-DE');
});
