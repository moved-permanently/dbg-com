import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageAlt, altText } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const blob = (id, name = 'x.png') => `${W}/resource/blob/${id}/0000/data/${name}`;

// order 183: the importer's alt table held one text per picture, so a German page could get English
// words (the Prisma margin calculator's results screen, live on a German page) and the reverse; an
// entry is now English text, or one text per language, and a page only ever gets its own language
test('altText: a plain entry is English, a per-language entry gives the page language only', () => {
  assert.equal(altText('Trading hours', 'en'), 'Trading hours');
  assert.equal(altText('Trading hours', 'en-GB'), 'Trading hours');
  assert.equal(altText('Trading hours', 'de'), '');
  assert.equal(altText({ de: 'Handelszeiten', en: 'Trading hours' }, 'de'), 'Handelszeiten');
  assert.equal(altText({ de: 'Handelszeiten', en: 'Trading hours' }, 'en'), 'Trading hours');
  assert.equal(altText({ de: 'Handelszeiten' }, 'en'), '');
  assert.equal(altText({ zh: '交易時段' }, 'zh-TW'), '交易時段');
  assert.equal(altText({ zh: '交易時段' }, 'en'), '');
  assert.equal(altText(undefined, 'de'), '');
});

test('imageAlt: a picture on pages of both languages has words in each', () => {
  assert.match(imageAlt(blob(2262818), '', 'en'), /^Eurex trading hours for select liquid futures/);
  assert.match(imageAlt(blob(2262818), '', 'de'), /^Eurex-Handelszeiten für ausgewählte liquide Futures/);
  assert.equal(imageAlt(blob(127250), '', 'de'), 'FactSet');
  assert.equal(imageAlt(blob(127250), '', 'en'), 'FactSet');
});

test('imageAlt: a German page never gets English words, an English page never German ones', () => {
  assert.match(imageAlt(blob(2801734), '', 'de'), /^Prisma-Online-Margin-Rechner/);
  assert.doesNotMatch(imageAlt(blob(2801734), '', 'de'), /calculator/);
  assert.equal(imageAlt(blob(3021820), 'Dies ist ein eingebettetes Bild', 'de'), '');
  assert.match(imageAlt(blob(4859942), '', 'de'), /^Parameter zur Berechnung des ESU-Entgelts/);
  assert.equal(imageAlt(blob(4859942), '', 'en'), '');
  // a correction of www's own alt is English: on a German page www's own alt stays
  assert.equal(imageAlt(blob(2865496), 'MS 2.3 timeline', 'de'), 'MS 2.3 timeline');
  assert.match(imageAlt(blob(2865496), 'MS 2.3 timeline', 'en'), /^Member Section Release 2\.7 timeline/);
});

test('imageAlt: the Taiwanese pages get the Chinese words, others none; English is the default', () => {
  assert.match(imageAlt(blob(2254506), '', 'zh-TW'), /^交易時段/);
  assert.equal(imageAlt(blob(2254506), '', 'en'), '');
  assert.match(imageAlt(blob(3021820), 'Dies ist ein eingebettetes Bild'), /^Eurex Repo average outstanding volume/);
});
