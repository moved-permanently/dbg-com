import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SOURCES, feedConfig, newsPath, refreshMs, formatStamp, REFRESH_MS,
} from '../blocks/news-feed/feed.js';

test('feeds is an authored source next to dbg-press, eurex-circulars and all', () => {
  assert.ok(SOURCES.includes('feeds'));
  assert.deepEqual(feedConfig({ source: 'feeds' }), { source: 'feeds', limit: 5 });
  assert.deepEqual(feedConfig({ source: ' Feeds ', limit: '8' }), { source: 'feeds', limit: 8 });
  assert.equal(newsPath({ source: 'feeds', limit: 8 }, 'de'), '/api/news?source=feeds&limit=8&lang=de');
});

test('feeds refresh every 20 s (the Worker caches them 15 s), the public lists every 10 min', () => {
  assert.equal(refreshMs('feeds'), 20 * 1000);
  assert.equal(refreshMs('dbg-press'), REFRESH_MS);
  assert.equal(refreshMs('eurex-circulars'), REFRESH_MS);
  assert.equal(refreshMs('all'), REFRESH_MS);
  assert.equal(refreshMs(undefined), REFRESH_MS);
});

test('items with a time show day and time in the visitor zone, the others the day', () => {
  const imported = { date: '2026-11-30', time: '2026-11-30T18:56:30.652Z' };
  assert.equal(formatStamp(imported, 'de-DE', 'Europe/Berlin'), '30.11.2026, 19:56');
  assert.equal(formatStamp(imported, 'en-GB', 'Europe/Berlin'), '30 Nov 2026, 19:56');
  assert.equal(formatStamp({ date: '2026-11-30' }, 'de-DE', 'Europe/Berlin'), '30.11.2026');
  assert.equal(formatStamp({ date: '2026-11-30', time: 'later' }, 'de-DE', 'Europe/Berlin'), '30.11.2026');
  assert.equal(formatStamp({}, 'de-DE'), '');
});
