import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showMore } from '../blocks/cards/show-more.js';

test('a long list shows its first 6 cards and a show-more button (www Insights)', () => {
  assert.deepEqual(showMore(153, false), { shown: 6, button: 'showMore' });
  assert.deepEqual(showMore(7, false), { shown: 6, button: 'showMore' });
});

test('opened, it shows every card and a show-less button', () => {
  assert.deepEqual(showMore(153, true), { shown: 153, button: 'showLess' });
});

test('6 cards or fewer: all of them, no button', () => {
  assert.deepEqual(showMore(6, false), { shown: 6, button: null });
  assert.deepEqual(showMore(2, true), { shown: 2, button: null });
  assert.deepEqual(showMore(0, false), { shown: 0, button: null });
});

test('the first count can be set', () => {
  assert.deepEqual(showMore(10, false, 3), { shown: 3, button: 'showMore' });
  assert.deepEqual(showMore(3, false, 3), { shown: 3, button: null });
});
