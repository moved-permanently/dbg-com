import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedConfig, newsPath, rssPath } from '../blocks/news-feed/feed.js';

test('feedConfig: eurex-news is an authored source; an optional tag row filters the items', () => {
  assert.deepEqual(feedConfig({ source: 'eurex-news' }), { source: 'eurex-news', limit: 5 });
  assert.deepEqual(feedConfig({ source: 'Eurex-News', limit: '5', tag: ' Focus ' }), { source: 'eurex-news', limit: 5, tag: 'Focus' });
  assert.deepEqual(feedConfig({ source: 'eurex-news', tag: ' ' }), { source: 'eurex-news', limit: 5 });
});

test('newsPath and rssPath carry the tag only when set', () => {
  assert.equal(newsPath({ source: 'eurex-news', limit: 5, tag: 'Focus' }, 'en'), '/api/news?source=eurex-news&limit=5&lang=en&tag=Focus');
  assert.equal(newsPath({ source: 'eurex-news', limit: 5 }, 'en'), '/api/news?source=eurex-news&limit=5&lang=en');
  assert.equal(rssPath({ source: 'eurex-news', tag: 'Focus' }, 'en'), '/api/news.rss?source=eurex-news&lang=en&tag=Focus');
  assert.equal(rssPath({ source: 'eurex-news' }, 'en'), '/api/news.rss?source=eurex-news&lang=en');
});
