import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedRows } from '../scripts/news-prefetch.js';

// order 177: the page script reads a news-feed block's key | value rows before the block's code
// has loaded, as the block does (scripts/market.js readRows), without changing the block
const cell = (text) => ({ textContent: text });
const row = (...cells) => ({ children: cells.map(cell) });

test('feedRows: key | value rows, keys in lower case, values trimmed', () => {
  const block = { children: [row(' Source ', ' dbg-ad-hoc '), row('limit', '10'), row('search', 'on')] };
  assert.deepEqual(feedRows(block), { source: 'dbg-ad-hoc', limit: '10', search: 'on' });
});

test('feedRows: a row without a key is skipped, a missing value is empty', () => {
  const block = { children: [row('', 'x'), row('tag'), row('source', 'dbg-press')] };
  assert.deepEqual(feedRows(block), { tag: '', source: 'dbg-press' });
  assert.deepEqual(feedRows({ children: [] }), {});
  assert.deepEqual(feedRows(null), {});
});
