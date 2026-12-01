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

test('the cards show-more button in the page language (Insights on www)', () => {
  assert.deepEqual(['showMore', 'showLess'].map((k) => label(k, 'de')), ['Mehr anzeigen', 'Weniger anzeigen']);
  assert.deepEqual(['showMore', 'showLess'].map((k) => label(k, 'en')), ['Show more', 'Show less']);
});

test('the glossary words in the page language (Börsenlexikon / Glossary on www)', () => {
  const de = ['glossaryPlaceholder', 'glossaryMissing', 'search', 'glossaryReset', 'glossaryResults', 'glossaryPerPage', 'glossarySort', 'glossaryTitleAsc', 'glossaryTitleDesc', 'glossaryRelevance', 'glossaryPages'].map((k) => label(k, 'de'));
  assert.deepEqual(de, ['Vertrauen in Märkte finden.', 'Input is missing', 'Suchen', 'Reset', 'Ergebnisse', 'Ergebnisse pro Seite', 'Sortieren', 'Titel aufsteigend', 'Titel absteigend', 'Relevanz', 'Seiten'], 'German as the block always had them');
  const en = ['glossaryPlaceholder', 'glossaryMissing', 'search', 'glossaryReset', 'glossaryResults', 'glossaryPerPage', 'glossarySort', 'glossaryTitleAsc', 'glossaryTitleDesc', 'glossaryRelevance', 'glossaryPages'].map((k) => label(k, 'en'));
  assert.deepEqual(en, ['Find trust in markets.', 'Input is missing', 'Search', 'Reset', 'results', 'Hits per page', 'Sort', 'Title ascending', 'Title descending', 'Relevance', 'Pages']);
});
