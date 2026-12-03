import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentLanguage } from '../tools/importer/transformers/eurex-cleanup.js';

// order 174: the Taiwanese pages (/ex-en/find/tc/...) are Traditional Chinese for Taiwan; www
// declares them zh-CN, zh or even en (STOXX, daily options, LTIR, credit), so the folder decides
test('contentLanguage: the Taiwanese pages are zh-TW, whatever www declares', () => {
  assert.equal(contentLanguage('zh-CN', '/ex-en/find/tc/products/dax'), 'zh-TW');
  assert.equal(contentLanguage('zh', '/ex-en/find/tc/products/dax'), 'zh-TW');
  assert.equal(contentLanguage('en', '/ex-en/find/tc/products/stoxx'), 'zh-TW');
  assert.equal(contentLanguage('', '/ex-en/find/tc/products'), 'zh-TW');
  assert.equal(contentLanguage('en', '/ex-en/find/tcx'), '');
});

test('contentLanguage: another language than the folder keeps www\'s tag', () => {
  assert.equal(contentLanguage('fr', '/ex-en/markets/x'), 'fr');
  assert.equal(contentLanguage('zh-CN', '/ex-en/markets/x'), 'zh-CN');
});

test('contentLanguage: nothing when www says the folder language or nothing', () => {
  assert.equal(contentLanguage('en', '/ex-en/markets'), '');
  assert.equal(contentLanguage('en-US', '/ex-en/markets'), '');
  assert.equal(contentLanguage('de', '/ex-de/maerkte'), '');
  assert.equal(contentLanguage('', '/ex-en/markets'), '');
  assert.equal(contentLanguage(undefined, '/ex-de'), '');
});
