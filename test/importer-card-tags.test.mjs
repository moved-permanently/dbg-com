import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tagLine } from '../tools/importer/lib/cardtags.js';

// www's magazine items on Insights carry a tag list (Podcast, Corporate, …): the importer writes it
// as one paragraph before the title, the tags separated by ", "
test('one tag', () => {
  assert.equal(tagLine(['Podcast']), 'Podcast');
});

test('several tags, trimmed, in order', () => {
  assert.equal(tagLine(['  Corporate ', 'Engagement']), 'Corporate, Engagement');
});

test('empty and repeated tags drop out', () => {
  assert.equal(tagLine(['Podcast', '', '  ', 'Podcast', 'Trading & Clearing']), 'Podcast, Trading & Clearing');
});

test('whitespace inside a tag collapses', () => {
  assert.equal(tagLine(['Innovation &\n  neue Technologien']), 'Innovation & neue Technologien');
});

test('no tags: empty string; missing input is safe', () => {
  assert.equal(tagLine([]), '');
  assert.equal(tagLine(undefined), '');
});
