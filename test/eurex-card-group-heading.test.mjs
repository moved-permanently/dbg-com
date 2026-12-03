import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardGroupHeading, cardGroupColumns } from '../tools/importer/parsers/eurex-utils.js';

// order 193: a www card group's own heading (section.dbx-card-group > header h2: Frankfurt 2022's
// "Highlights" and "Stream 1: Markets & Regulation" …, the Korean hub's 인터넷 강의, SARON Futures
// Highlights) was dropped with its header: the cards ran on without it on 12 pages. It goes before
// the group's teaser row, at www's level
test('cardGroupHeading: the group heading with its level', () => {
  assert.deepEqual(cardGroupHeading('  Stream 1: Markets &\n  Regulation ', 'H2'), { level: 2, text: 'Stream 1: Markets & Regulation' });
  assert.deepEqual(cardGroupHeading('인터넷 강의', 'h3'), { level: 3, text: '인터넷 강의' });
  assert.deepEqual(cardGroupHeading('Videos', 'H1'), { level: 2, text: 'Videos' });
  assert.deepEqual(cardGroupHeading('Videos', 'H6'), { level: 4, text: 'Videos' });
  assert.deepEqual(cardGroupHeading('Videos', 'DIV'), { level: 2, text: 'Videos' });
});

test('cardGroupHeading: no heading without words', () => {
  assert.equal(cardGroupHeading('', 'H2'), null);
  assert.equal(cardGroupHeading('   ', 'H2'), null);
  assert.equal(cardGroupHeading(undefined, 'H2'), null);
});

// a row of one-card groups merges into one teaser row (order 160) only when no group has a heading:
// merged, all but the first group's heading would be lost
test('cardGroupColumns: one-card groups with a heading stay group by group', () => {
  assert.equal(cardGroupColumns([1, 1], [false, false]), 2);
  assert.equal(cardGroupColumns([1, 1], [true, false]), 0);
  assert.equal(cardGroupColumns([1, 1, 1], [false, false, true]), 0);
  assert.equal(cardGroupColumns([1, 1]), 2);
});
