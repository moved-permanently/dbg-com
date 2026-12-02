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

/* order 105: with the search field, an IR list asks /api/news for all it has (up to 300) */
/* order 117: the press sources page like the IR lists (dbg-edge order 114): up to 300 as well */
test('searchLimit: up to 300 items for the IR lists and the press sources, 50 for the others', async () => {
  const { searchLimit } = await import('../blocks/news-feed/feed.js');
  ['dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory', 'dbg-press', 'eurex-circulars', 'eurex-news']
    .forEach((s) => assert.equal(searchLimit(s), 300, s));
  ['feeds', 'all', 'eurex-quotes', undefined].forEach((s) => assert.equal(searchLimit(s), 50, String(s)));
});
