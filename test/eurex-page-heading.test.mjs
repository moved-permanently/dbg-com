import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageHeading } from '../tools/importer/transformers/eurex-cleanup.js';

test('pageHeading: the page title without the site suffix, for pages whose source has no h1', () => {
  assert.equal(pageHeading('Find Futures & Options | Eurex Product Search'), 'Find Futures & Options');
  assert.equal(pageHeading('Rules & Regs'), 'Rules & Regs');
  assert.equal(pageHeading('Corporate actions'), 'Corporate actions');
  assert.equal(pageHeading('Events & Webinars I Eurex'), 'Events & Webinars');
  assert.equal(pageHeading('  Sanctions  |  Eurex  '), 'Sanctions');
});

test('pageHeading: nothing usable gives an empty heading', () => {
  assert.equal(pageHeading(''), '');
  assert.equal(pageHeading(undefined), '');
  assert.equal(pageHeading(' | Eurex'), '');
});
