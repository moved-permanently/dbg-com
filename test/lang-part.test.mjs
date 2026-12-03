import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partLanguage } from '../scripts/lang.js';

// order 174: the Taiwanese Eurex pages live under /ex-en (English header, footer and labels) but
// their main content is Chinese; a `content-language` metadata value marks main with its language
// (WCAG 3.1.2), so the page language and the labels stay English
test('partLanguage: a content language other than the page language marks main', () => {
  assert.equal(partLanguage('zh-TW', 'en'), 'zh-TW');
  assert.equal(partLanguage(' ZH-tw ', 'en'), 'zh-tw');
  assert.equal(partLanguage('de', 'en-GB'), 'de');
});

test('partLanguage: nothing when it is the page language, empty or no language tag', () => {
  assert.equal(partLanguage('en', 'en'), '');
  assert.equal(partLanguage('en-GB', 'en'), '');
  assert.equal(partLanguage('', 'de'), '');
  assert.equal(partLanguage(undefined, 'de'), '');
  assert.equal(partLanguage('Chinese please', 'en'), '');
});
