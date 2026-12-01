import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitTags } from '../blocks/cards/tags.js';

// variant tags: the paragraph before a card's title holds its tags, separated by commas
test('one tag', () => {
  assert.deepEqual(splitTags('Podcast'), ['Podcast']);
});

test('several tags, trimmed', () => {
  assert.deepEqual(splitTags(' Corporate ,Engagement '), ['Corporate', 'Engagement']);
});

test('an ampersand stays inside its tag', () => {
  assert.deepEqual(splitTags('Trading & Clearing, Podcast'), ['Trading & Clearing', 'Podcast']);
});

test('empty parts and repeats drop out', () => {
  assert.deepEqual(splitTags('Podcast,, ,Podcast'), ['Podcast']);
});

test('nothing authored: no tags', () => {
  assert.deepEqual(splitTags(''), []);
  assert.deepEqual(splitTags(undefined), []);
});
