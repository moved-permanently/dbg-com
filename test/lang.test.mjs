import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageLanguage } from '../scripts/lang.js';

const GROUP = 'main--dbg-com--moved-permanently.aem.page';
const EUREX = 'main--dbg-eurex--moved-permanently.aem.page';

test('a lang metadata value wins', () => {
  assert.equal(pageLanguage({ meta: 'en', path: '/dbg-de/media', hostname: GROUP }), 'en');
  assert.equal(pageLanguage({ meta: ' DE ', path: '/ex-en/markets', hostname: EUREX }), 'de');
  assert.equal(pageLanguage({ meta: 'en-GB', path: '/dbg-de', hostname: GROUP }), 'en-GB');
});

test('an invalid lang metadata value is ignored', () => {
  assert.equal(pageLanguage({ meta: 'English please', path: '/ex-en', hostname: EUREX }), 'en');
  assert.equal(pageLanguage({ meta: '', path: '/dbg-de', hostname: EUREX }), 'de');
});

test('then the language folder of the path', () => {
  assert.equal(pageLanguage({ path: '/ex-en/find/circulars/circular-5789404', hostname: GROUP }), 'en');
  assert.equal(pageLanguage({ path: '/dbg-en', hostname: GROUP }), 'en');
  assert.equal(pageLanguage({ path: '/dbg-en/media', hostname: GROUP }), 'en');
  assert.equal(pageLanguage({ path: '/dbg-de/investor-relations', hostname: EUREX }), 'de');
  assert.equal(pageLanguage({ path: '/dbg-de', hostname: EUREX }), 'de');
  assert.equal(pageLanguage({ path: '/dbg-denken', hostname: EUREX }), 'en', 'not a language folder');
});

test('then the site: Eurex English, the group German', () => {
  assert.equal(pageLanguage({ path: '/', hostname: EUREX }), 'en');
  assert.equal(pageLanguage({ path: '/', hostname: 'eurex.goeslive.today' }), 'en');
  assert.equal(pageLanguage({ path: '/library/blocks/site-search', hostname: GROUP }), 'de');
  assert.equal(pageLanguage({ path: '/', hostname: 'deutsche-boerse.goeslive.today' }), 'de');
  assert.equal(pageLanguage({ path: '/content/dbg-de', hostname: 'localhost' }), 'de');
  assert.equal(pageLanguage({}), 'de');
});
