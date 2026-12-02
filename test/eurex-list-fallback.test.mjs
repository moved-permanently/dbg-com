import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fallbackList } from '../tools/importer/parsers/eurex-data-placeholders.js';

// order 137: www's search lists the importer has no special rule for fell through to the live
// circulars feed: ISV & Service Provider (91 vendors), Suspension Reports, and Anleihen (0 results)
test('fallbackList: the circulars pages keep the live circulars feed', () => {
  assert.equal(fallbackList({ kind: 'circulars', entries: 10 }), 'feed');
  assert.equal(fallbackList({ kind: 'circulars', entries: 0 }), 'feed');
});

test('fallbackList: another list with entries becomes result cards, an empty one goes', () => {
  assert.equal(fallbackList({ kind: '', entries: 91 }), 'cards');
  assert.equal(fallbackList({ kind: '', entries: 0 }), 'empty');
  assert.equal(fallbackList({}), 'empty');
});
