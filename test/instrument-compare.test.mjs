import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareRows, configFromRows, pickBest, compareLabels,
} from '../blocks/instrument-compare/compare.js';

const SAP = {
  isin: 'DE0007164600', wkn: '716460', symbol: 'SAP', name: 'SAP SE O.N.', type: 'Share', issuer: null, underlying: null, currency: 'EUR', venue: 'Xetra', maturity: null, strike: null, segment: 'DAX', testData: false,
};
const KO = {
  isin: 'DE000TEST0001', wkn: null, symbol: null, name: 'Knock-out SAP 180', type: 'Knock-out', issuer: 'Mainufer Bank', underlying: 'SAP', currency: 'EUR', venue: 'Frankfurt', maturity: '2027-12-17', strike: 180.5, segment: null, testData: true,
};

test('compareRows: every field in a fixed order, values side by side, same or different', () => {
  const rows = compareRows(SAP, KO, 'en');
  assert.deepEqual(rows.map((r) => r.key), ['name', 'isin', 'wkn', 'symbol', 'type', 'underlying', 'issuer', 'venue', 'segment', 'currency', 'maturity', 'strike', 'testData']);
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.deepEqual(by.currency, { key: 'currency', label: 'Currency', a: 'EUR', b: 'EUR', same: true });
  assert.deepEqual(by.type, { key: 'type', label: 'Type', a: 'Share', b: 'Knock-out', same: false });
  assert.equal(by.issuer.a, '–');
  assert.equal(by.maturity.b, '17 Dec 2027');
  assert.equal(by.strike.b, '180.5');
  assert.deepEqual([by.testData.a, by.testData.b], ['no', 'yes']);
});

test('compareRows: German labels and formats; a missing side shows dashes and is never "same"', () => {
  const rows = compareRows(SAP, KO, 'de');
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(by.maturity.label, 'Fälligkeit');
  assert.equal(by.maturity.b, '17.12.2027');
  assert.equal(by.strike.b, '180,5');
  assert.deepEqual([by.testData.a, by.testData.b], ['nein', 'ja']);
  const half = Object.fromEntries(compareRows(SAP, null, 'de').map((r) => [r.key, r]));
  assert.deepEqual([half.isin.b, half.isin.same, half.issuer.same], ['–', false, false]);
});

test('configFromRows: the preset instruments from the block rows (left / right, case-insensitive)', () => {
  assert.deepEqual(configFromRows([['Left', 'DE0007164600'], ['right', ' DE0005810055 '], ['note', 'x']]), { left: 'DE0007164600', right: 'DE0005810055' });
  assert.deepEqual(configFromRows([]), { left: '', right: '' });
});

test('pickBest: an exact ISIN first, then real instruments before test data, else the first hit', () => {
  const option = { ...SAP, type: 'Option', venue: 'Eurex' };
  assert.equal(pickBest([KO, option, SAP], 'de0007164600'), option);
  assert.equal(pickBest([KO, SAP], 'sap'), SAP);
  assert.equal(pickBest([KO], 'sap'), KO);
  assert.equal(pickBest([], 'x'), null);
});

test('compareLabels: the block texts in the page language (German default)', () => {
  assert.equal(compareLabels('en').search, 'Search name, ISIN or WKN');
  assert.equal(compareLabels('de-DE').search, 'Name, ISIN oder WKN suchen');
  assert.equal(compareLabels('fr').search, 'Name, ISIN oder WKN suchen');
});
