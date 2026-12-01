import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stacksLinks } from '../blocks/table/table.js';

test('stacksLinks: a cell with two link paragraphs one after the other (Impressum social media)', () => {
  // per cell: for each paragraph, whether it is a link paragraph
  assert.equal(stacksLinks([[false, true, true, true], [false, false, false, false]]), true);
  assert.equal(stacksLinks([[false], [true, true]]), true, 'any cell');
});

test('stacksLinks: single links, or links with text between them, keep the 22 px lines', () => {
  assert.equal(stacksLinks([[true], [true]]), false, 'one link per cell');
  assert.equal(stacksLinks([[true, false, true]]), false, 'not one after the other');
  assert.equal(stacksLinks([[], []]), false);
  assert.equal(stacksLinks([]), false);
});
