import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLayoutTable } from '../blocks/table/layout.js';

// order 143: a table that lays out label and text side by side (Unternehmensgeschichte's 37
// timeline tables: month | event; More Logins: service | links; Medienkontakte: company | contact)
// is announced without table semantics; data tables keep theirs (Stammdaten: Name | Deutsche
// Börse AG; Kredit-Ratings; Meldung von Schwachstellen: name | profile | date)
const c = (text, o = {}) => ({ text, link: false, media: false, ...o });
const long = 'Das computergestützte Kursinformationssystem KISS löst die Kursanzeigetafel ab.';

test('isLayoutTable: rows of a short label beside running text, an empty first row allowed', () => {
  assert.equal(isLayoutTable([[c(''), c('')], [c('September'), c(long)], [c('Oktober'), c(long)]]), true);
  assert.equal(isLayoutTable([[c('Oktober'), c(long)], [c('November'), c(long)]]), true);
  assert.equal(isLayoutTable([[c('Member Section'), c(`${long} Company Administration, Invoices`)]]), true);
});

test('isLayoutTable: data tables are not layout', () => {
  // key and short value
  assert.equal(isLayoutTable([[c(''), c('')], [c('Name'), c('Deutsche Börse AG')], [c('ISIN'), c('DE0005810055')]]), false);
  // a header row with text
  assert.equal(isLayoutTable([[c('Periode'), c('Anzahl Aktien')], [c('2012'), c('401.856')]]), false);
  // three columns
  assert.equal(isLayoutTable([[c(''), c(''), c('')], [c('Parth Narula'), c(long), c('08.07.2024')]]), false);
  // a linked or long first cell is not a label
  assert.equal(isLayoutTable([[c('Juli', { link: true }), c(long)]]), false);
  assert.equal(isLayoutTable([[c('Alphavalue, Sylvain Perrel und andere Analysten'), c(long)]]), false);
  // a picture in the first row makes it no empty row
  assert.equal(isLayoutTable([[c('', { media: true }), c('')], [c('Mai'), c(long)]]), false);
  assert.equal(isLayoutTable([]), false);
  assert.equal(isLayoutTable([[c(''), c('')]]), false);
  assert.equal(isLayoutTable(undefined), false);
});
