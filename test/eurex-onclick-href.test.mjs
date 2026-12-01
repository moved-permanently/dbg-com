import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onclickHref } from '../tools/importer/transformers/eurex-cleanup.js';

test('onclickHref: the address of a www link button (MDS: Find out more)', () => {
  assert.equal(onclickHref("window.location.href='https://www.mds.deutsche-boerse.com/mds-en/'"), 'https://www.mds.deutsche-boerse.com/mds-en/');
  assert.equal(onclickHref('window.location.href="/ex-en/data"'), '/ex-en/data');
  assert.equal(onclickHref("location.href = 'https://www.eurex.com/ex-en'; return false;"), 'https://www.eurex.com/ex-en');
});

test('onclickHref: other scripts and other schemes give no address', () => {
  assert.equal(onclickHref('toggleMenu()'), '');
  assert.equal(onclickHref("window.location.href='javascript:void(0)'"), '');
  assert.equal(onclickHref(''), '');
  assert.equal(onclickHref(undefined), '');
});
