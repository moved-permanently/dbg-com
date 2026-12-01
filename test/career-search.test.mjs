import { test } from 'node:test';
import assert from 'node:assert/strict';
import { opensNewWindow } from '../blocks/career-search/career-search.js';

test('a search form on another host opens a new window (the group careers portal)', () => {
  assert.equal(opensNewWindow('https://careers.deutsche-boerse.com/search', 'https://deutsche-boerse.goeslive.today/dbg-de'), true);
});

test('a search form on the page host stays in the window (the Eurex product search)', () => {
  assert.equal(opensNewWindow('https://eurex.goeslive.today/ex-en/markets/productsearch', 'https://eurex.goeslive.today/ex-en'), false);
  assert.equal(opensNewWindow('/ex-en/markets/productsearch', 'https://main--dbg-eurex--moved-permanently.aem.page/ex-en'), false);
});
