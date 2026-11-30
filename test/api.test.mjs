import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiUrl } from '../scripts/api.js';

test('on a brand host the API is same-origin', () => {
  assert.equal(apiUrl('/api/news', 'deutsche-boerse.goeslive.today'), '/api/news');
  assert.equal(apiUrl('/api/news', 'eurex.goeslive.today'), '/api/news');
});

test('previews and localhost use the brand host of their site', () => {
  assert.equal(apiUrl('/api/news', 'main--dbg-com--moved-permanently.aem.page'), 'https://deutsche-boerse.goeslive.today/api/news');
  assert.equal(apiUrl('/api/news', 'main--dbg-eurex--moved-permanently.aem.live'), 'https://eurex.goeslive.today/api/news');
  assert.equal(apiUrl('/api/x?a=1', 'localhost'), 'https://deutsche-boerse.goeslive.today/api/x?a=1');
});
