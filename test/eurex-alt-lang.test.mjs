import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altLanguage } from '../tools/importer/transformers/eurex-cleanup.js';

// order 188: the cleanup's own afterTransform pass gave every picture its DA copy and alt in English
// (finishPage without a language), before the import script's pass with the page language: the
// Taiwanese pictures lost their Chinese words and a German page would get English ones. Both passes
// now take the same language: the content language where it is not the folder's, else the folder's
test('altLanguage: the Taiwanese pages are zh-TW, German pages de, English pages en', () => {
  assert.equal(altLanguage('zh-CN', 'https://www.eurex.com/ex-en/find/tc/trading-hours-statistics'), 'zh-TW');
  assert.equal(altLanguage('en', 'https://www.eurex.com/ex-en/find/tc'), 'zh-TW');
  assert.equal(altLanguage('de', 'https://www.eurex.com/ex-de/handel/handelszeiten/verlaengerte-handelszeiten'), 'de');
  assert.equal(altLanguage('en', 'https://www.eurex.com/ex-en/markets/vol/vstoxx/Focus-Day'), 'en');
});

test('altLanguage: an address outside the folders or none gives English', () => {
  assert.equal(altLanguage('', ''), 'en');
  assert.equal(altLanguage(undefined, 'https://www.eurex.com/'), 'en');
  assert.equal(altLanguage('de', 'not a url'), 'en');
});
