import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardTopic, cardTeaser } from '../blocks/news-feed/feed.js';

// order 127: the IR list cards as on www (variant results). Ad-hoc and other regulatory items carry
// tags (their topic is tags[0]): chips; voting rights carry only a topic, which www writes as a
// plain line beside the date (div.categories)
test('cardTopic: tags become chips, the topic adds nothing then', () => {
  assert.deepEqual(cardTopic({ tags: ['Ad-hoc-Meldung'], topic: 'Ad-hoc-Meldung' }), { chips: ['Ad-hoc-Meldung'], line: null });
  assert.deepEqual(cardTopic({ tags: ['A', '', 'B'] }), { chips: ['A', 'B'], line: null });
});

test('cardTopic: no tags, a topic: the plain topic line (voting rights)', () => {
  assert.deepEqual(cardTopic({ tags: [], topic: 'Regulatorische Meldung' }), { chips: [], line: 'Regulatorische Meldung' });
  assert.deepEqual(cardTopic({ topic: '  Regulatory announcement ' }), { chips: [], line: 'Regulatory announcement' });
});

test('cardTopic: neither: nothing', () => {
  assert.deepEqual(cardTopic({ tags: [], topic: null }), { chips: [], line: null });
  assert.deepEqual(cardTopic({}), { chips: [], line: null });
  assert.deepEqual(cardTopic(undefined), { chips: [], line: null });
});

test('cardTeaser: the teaser text, whitespace collapsed; empty or missing: null', () => {
  assert.equal(cardTeaser({ teaser: 'Deutsche Börse AG  /\n Vorabbekanntmachung' }), 'Deutsche Börse AG / Vorabbekanntmachung');
  assert.equal(cardTeaser({ teaser: '' }), null);
  assert.equal(cardTeaser({ teaser: '   ' }), null);
  assert.equal(cardTeaser({ teaser: null }), null);
  assert.equal(cardTeaser({}), null);
  assert.equal(cardTeaser(undefined), null);
});
