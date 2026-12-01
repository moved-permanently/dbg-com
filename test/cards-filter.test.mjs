import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  topicCounts, rowTopics, activeTopic, filterHref, matching, filterLabels,
} from '../blocks/cards/filter.js';

// the topics of the cards in the page (variant tags), one list per card
const cards = [['Podcast'], ['Corporate', 'Engagement'], ['Podcast'], [], ['Engagement'], ['Podcast', 'Corporate']];

test('topicCounts: one entry per topic, the most frequent first, ties in page order', () => {
  assert.deepEqual(topicCounts(cards), [
    { topic: 'Podcast', count: 3 }, { topic: 'Corporate', count: 2 }, { topic: 'Engagement', count: 2 },
  ]);
});

test('topicCounts: a topic twice on one card counts once; no cards, no topics', () => {
  assert.deepEqual(topicCounts([['A', 'A'], ['A']]), [{ topic: 'A', count: 2 }]);
  assert.deepEqual(topicCounts([]), []);
  assert.deepEqual(topicCounts(undefined), []);
});

test('activeTopic: the topic from ?topic= when the page has it', () => {
  const topics = ['Podcast', 'Trading & Clearing'];
  assert.equal(activeTopic('?topic=Podcast', topics), 'Podcast');
  assert.equal(activeTopic('?x=1&topic=Trading%20%26%20Clearing', topics), 'Trading & Clearing');
  assert.equal(activeTopic('?topic=Trading+%26+Clearing', topics), 'Trading & Clearing');
});

test('activeTopic: none, unknown or empty -> null (all cards)', () => {
  assert.equal(activeTopic('', ['Podcast']), null);
  assert.equal(activeTopic('?topic=Nope', ['Podcast']), null);
  assert.equal(activeTopic('?topic=', ['Podcast']), null);
  assert.equal(activeTopic(undefined, undefined), null);
});

test('filterHref: sets or removes the topic, keeps other parameters and the anchor', () => {
  assert.equal(filterHref('https://x.test/a/b?q=1#top', 'Podcast'), 'https://x.test/a/b?q=1&topic=Podcast#top');
  assert.equal(filterHref('https://x.test/a/b?topic=Podcast&q=1', null), 'https://x.test/a/b?q=1');
  assert.equal(filterHref('https://x.test/a/b?topic=Podcast', 'Trading & Clearing'), 'https://x.test/a/b?topic=Trading+%26+Clearing');
  assert.equal(filterHref('https://x.test/a/b', null), 'https://x.test/a/b');
});

test('matching: the indexes of the cards with the topic; no topic: every card', () => {
  assert.deepEqual(matching(cards, 'Podcast'), [0, 2, 5]);
  assert.deepEqual(matching(cards, 'Engagement'), [1, 4]);
  assert.deepEqual(matching(cards, null), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(matching(cards, 'Nope'), []);
});

test('filterLabels: button texts, group name and the announcement in the page language', () => {
  const de = filterLabels('de');
  assert.equal(de.all(153), 'Alle (153)');
  assert.equal(de.topic('Podcast', 53), 'Podcast (53)');
  assert.equal(de.group, 'Beiträge nach Thema filtern');
  assert.equal(de.status(1, 'Podcast'), '1 Beitrag zum Thema Podcast');
  assert.equal(de.status(53, 'Podcast'), '53 Beiträge zum Thema Podcast');
  assert.equal(de.status(153, null), 'Alle 153 Beiträge');
  const en = filterLabels('en-GB');
  assert.equal(en.all(134), 'All (134)');
  assert.equal(en.group, 'Filter articles by topic');
  assert.equal(en.status(1, 'Corporate'), '1 article on Corporate');
  assert.equal(en.status(12, 'Corporate'), '12 articles on Corporate');
  assert.equal(en.status(134, null), 'All 134 articles');
});

test('topicCounts with a minimum: only topics on at least that many cards (the filter row: 3)', () => {
  assert.deepEqual(topicCounts(cards, 3), [{ topic: 'Podcast', count: 3 }]);
  assert.deepEqual(topicCounts(cards, 2).map((t) => t.topic), ['Podcast', 'Corporate', 'Engagement']);
  assert.deepEqual(topicCounts(cards, 9), []);
});

test('rowTopics: the topics with buttons, plus a smaller active topic from a shared link', () => {
  assert.deepEqual(rowTopics(cards, null, 3).map((t) => t.topic), ['Podcast']);
  assert.deepEqual(rowTopics(cards, 'Engagement', 3), [{ topic: 'Podcast', count: 3 }, { topic: 'Engagement', count: 2 }]);
  assert.deepEqual(rowTopics(cards, 'Podcast', 3).map((t) => t.topic), ['Podcast']);
});
