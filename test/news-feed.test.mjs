import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  feedConfig, newsPath, formatDay, safeUrl, REFRESH_MS, titleTag,
} from '../blocks/news-feed/feed.js';

test('feedConfig: source and limit from the authored rows, with defaults', () => {
  assert.deepEqual(feedConfig({ source: 'dbg-press', limit: '5' }), { source: 'dbg-press', limit: 5 });
  assert.deepEqual(feedConfig({ source: ' Eurex-Circulars ', limit: '3 ' }), { source: 'eurex-circulars', limit: 3 });
  assert.deepEqual(feedConfig({}), { source: 'all', limit: 5 });
  assert.deepEqual(feedConfig({ source: 'twitter', limit: 'many' }), { source: 'all', limit: 5 });
  assert.deepEqual(feedConfig({ limit: '0' }), { source: 'all', limit: 1 });
  assert.deepEqual(feedConfig({ limit: '500' }), { source: 'all', limit: 50 });
});

test('newsPath asks /api/news in the page language', () => {
  assert.equal(newsPath({ source: 'dbg-press', limit: 5 }, 'de'), '/api/news?source=dbg-press&limit=5&lang=de');
  assert.equal(newsPath({ source: 'all', limit: 10 }, 'en-GB'), '/api/news?source=all&limit=10&lang=en');
});

test('formatDay shows the calendar day as given, without a time zone shift', () => {
  assert.equal(formatDay('2026-11-30', 'de-DE'), '30.11.2026');
  assert.equal(formatDay('2026-01-02', 'en-GB'), '2 Jan 2026');
  assert.equal(formatDay('', 'de-DE'), '');
  assert.equal(formatDay('soon', 'de-DE'), 'soon');
});

test('safeUrl keeps http(s) links only', () => {
  assert.equal(safeUrl('https://www.eurex.com/ex-en/find/circulars/circular-5789404'), 'https://www.eurex.com/ex-en/find/circulars/circular-5789404');
  assert.equal(safeUrl(['javascript', 'alert(1)'].join(':')), '');
  assert.equal(safeUrl(undefined), '');
});

test('the feed refreshes every 10 minutes', () => {
  assert.equal(REFRESH_MS, 10 * 60 * 1000);
});

test('titleTag: item titles go one level below the last heading before the feed', () => {
  assert.equal(titleTag('H1'), 'h2');
  assert.equal(titleTag('H2'), 'h3');
  assert.equal(titleTag('h3'), 'h4');
  assert.equal(titleTag('H6'), 'h6');
  assert.equal(titleTag(''), 'h2');
  assert.equal(titleTag(undefined), 'h2');
});

test('rssPath and rssLabel: the feed of the block in the page language', async () => {
  const { rssPath, rssLabel } = await import('../blocks/news-feed/feed.js');
  assert.equal(rssPath({ source: 'all', limit: 5 }, 'de'), '/api/news.rss?source=all&lang=de');
  assert.equal(rssPath({ source: 'dbg-press', limit: 5 }, 'en-GB'), '/api/news.rss?source=dbg-press&lang=en');
  assert.equal(rssLabel('de'), 'RSS-Feed dieser Meldungen');
  assert.equal(rssLabel('en'), 'RSS feed of this news');
});
