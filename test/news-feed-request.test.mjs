import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestPath, newsPath, feedConfig } from '../blocks/news-feed/feed.js';

// order 177: the page script starts the list's /api/news request before the block's code has
// loaded (the IR lists' LCP is the first item's title); both must ask the same path
test('requestPath: a plain list asks its limit', () => {
  assert.equal(requestPath({ source: 'dbg-press', limit: '5' }, 'de'), '/api/news?source=dbg-press&limit=5&lang=de');
  assert.equal(requestPath({}, 'en'), '/api/news?source=all&limit=5&lang=en');
  assert.equal(requestPath({ source: 'eurex-news', tag: 'Focus', limit: '5' }, 'en'), '/api/news?source=eurex-news&limit=5&lang=en&tag=Focus');
});

test('requestPath: a list with the search option asks the whole list it pages over', () => {
  assert.equal(requestPath({ source: 'dbg-ad-hoc', limit: '10', search: 'on' }, 'de'), '/api/news?source=dbg-ad-hoc&limit=300&lang=de');
  assert.equal(requestPath({ source: 'dbg-voting-rights', limit: '10', search: 'pages' }, 'en'), '/api/news?source=dbg-voting-rights&limit=300&lang=en');
  assert.equal(requestPath({ source: 'feeds', limit: '10', search: 'on' }, 'en'), '/api/news?source=feeds&limit=50&lang=en');
});

test('requestPath: the same path the block built before (newsPath of its config)', () => {
  const rows = { source: 'eurex-circulars', limit: '20' };
  assert.equal(requestPath(rows, 'en'), newsPath(feedConfig(rows), 'en'));
});
