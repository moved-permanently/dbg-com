import { test } from 'node:test';
import assert from 'node:assert/strict';
import { label } from '../scripts/labels.js';

test('German pages keep the labels the blocks always had', () => {
  assert.equal(label('share', 'de'), 'Teilen');
  assert.equal(label('print', 'de'), 'Drucken');
  assert.equal(label('previous', 'de'), 'Zurück');
  assert.equal(label('next', 'de'), 'Weiter');
  assert.equal(label('slide', 'de'), 'Bild');
  assert.equal(label('subnav', 'de'), 'Unternavigation');
});

test('English pages (Eurex, /dbg-en/) get English labels', () => {
  assert.equal(label('share', 'en'), 'Share');
  assert.equal(label('print', 'en'), 'Print');
  assert.equal(label('previous', 'en'), 'Previous');
  assert.equal(label('next', 'en'), 'Next');
  assert.equal(label('slide', 'en'), 'Slide');
  assert.equal(label('subnav', 'en'), 'Sub-navigation');
  assert.equal(label('share', 'en-GB'), 'Share');
});

test('unknown languages fall back to German, unknown keys to the key', () => {
  assert.equal(label('print', 'fr'), 'Drucken');
  assert.equal(label('print', ''), 'Drucken');
  assert.equal(label('print'), 'Drucken');
  assert.equal(label('nope', 'en'), 'nope');
});
