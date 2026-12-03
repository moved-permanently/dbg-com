import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentLanguage } from '../tools/importer/transformers/eurex-cleanup.js';

// order 174: www declares the Taiwanese pages (/ex-en/find/tc/...) zh-CN, but their text is
// Traditional Chinese for Taiwan; the importer gives them a Content Language row, zh-TW
test('contentLanguage: the Taiwanese pages are zh-TW', () => {
  assert.equal(contentLanguage('zh-CN', '/ex-en/find/tc/products/dax'), 'zh-TW');
  assert.equal(contentLanguage('zh-CN', '/ex-en/find/tc/products'), 'zh-TW');
});

test('contentLanguage: another language than the folder keeps www\'s tag', () => {
  assert.equal(contentLanguage('fr', '/ex-en/markets/x'), 'fr');
  assert.equal(contentLanguage('zh-CN', '/ex-en/markets/x'), 'zh-CN');
});

test('contentLanguage: nothing when www says the folder language or nothing', () => {
  assert.equal(contentLanguage('en', '/ex-en/markets'), '');
  assert.equal(contentLanguage('en-US', '/ex-en/markets'), '');
  assert.equal(contentLanguage('de', '/ex-de/maerkte'), '');
  assert.equal(contentLanguage('', '/ex-en/find/tc/products/dax'), '');
  assert.equal(contentLanguage(undefined, '/ex-de'), '');
});
