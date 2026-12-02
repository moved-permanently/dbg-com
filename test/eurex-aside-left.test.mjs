import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sideBySideStyle } from '../tools/importer/parsers/eurex-utils.js';

// www's German home has Produkte before (left of) Preise, the English home after (order 137)
test('sideBySideStyle: a link list that comes first on www stays first (aside-left)', () => {
  assert.equal(sideBySideStyle(true), 'side-by-side, aside-left');
});

test('sideBySideStyle: a link list after the tabs keeps the shared layout', () => {
  assert.equal(sideBySideStyle(false), 'side-by-side');
  assert.equal(sideBySideStyle(), 'side-by-side');
});
