import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedConfig, newsPath, rssPath } from '../blocks/news-feed/feed.js';

// order 59: the IR announcement lists as authored sources of the news-feed block
const IR = ['dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory'];

test('feedConfig: the IR lists are authored sources (any case, with a limit)', () => {
  IR.forEach((source) => {
    assert.deepEqual(feedConfig({ source }), { source, limit: 5 });
    assert.deepEqual(feedConfig({ source: ` ${source.toUpperCase()} `, limit: '10' }), { source, limit: 10 });
  });
});

test('newsPath and rssPath of an IR source follow the page language', () => {
  assert.equal(newsPath({ source: 'dbg-ad-hoc', limit: 10 }, 'de'), '/api/news?source=dbg-ad-hoc&limit=10&lang=de');
  assert.equal(newsPath({ source: 'dbg-voting-rights', limit: 10 }, 'en'), '/api/news?source=dbg-voting-rights&limit=10&lang=en');
  assert.equal(rssPath({ source: 'dbg-regulatory' }, 'de-DE'), '/api/news.rss?source=dbg-regulatory&lang=de');
});
