import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstTabPath, FIRST_TABS } from '../tools/importer/lib/first-tabs.js';

// order 159: www forwards a tab page's address to its first tab (/regulation-hd ->
// /regulation-hd/siu), and the showcase keeps that first tab's content at the forwarding address.
// A www link to the first tab (the other tabs' rows link it so) goes to the showcase page that
// holds it.
const WWW = 'https://www.deutsche-boerse.com';

test('a www link to a first tab goes to the showcase page that holds it', () => {
  assert.equal(firstTabPath(`${WWW}/dbg-de/ueber-uns/regulierung/regulation-hd/siu`), '/dbg-de/ueber-uns/regulierung/regulation-hd');
  assert.equal(firstTabPath(`${WWW}/dbg-de/ueber-uns/regulierung/regulation-hd/siu/`), '/dbg-de/ueber-uns/regulierung/regulation-hd');
  assert.equal(firstTabPath('https://deutsche-boerse.com/dbg-de/ueber-uns/regulierung/regulation-hd/SIU'), '/dbg-de/ueber-uns/regulierung/regulation-hd');
  assert.equal(firstTabPath('/dbg-de/ueber-uns/regulierung/regulation-hd/siu', `${WWW}/dbg-de/ueber-uns/regulierung/regulation-hd/crdiv`), '/dbg-de/ueber-uns/regulierung/regulation-hd');
});

test('the hash stays; other links, hosts and odd values give null', () => {
  assert.equal(firstTabPath(`${WWW}/dbg-de/ueber-uns/regulierung/regulation-hd/siu#ziele`), '/dbg-de/ueber-uns/regulierung/regulation-hd#ziele');
  assert.equal(firstTabPath(`${WWW}/dbg-de/ueber-uns/regulierung/regulation-hd/crdiv`), null);
  assert.equal(firstTabPath('https://www.eurex.com/dbg-de/ueber-uns/regulierung/regulation-hd/siu'), null);
  assert.equal(firstTabPath('mailto:ir@deutsche-boerse.com'), null);
  assert.equal(firstTabPath(''), null);
  assert.equal(firstTabPath(null), null);
});

test('FIRST_TABS: lower-case www paths of first tabs to showcase paths one level up', () => {
  const entries = Object.entries(FIRST_TABS);
  assert.ok(entries.length > 0);
  entries.forEach(([tab, page]) => {
    assert.equal(tab, tab.toLowerCase());
    assert.match(tab, /^\/dbg-(de|en)\//);
    assert.equal(tab.slice(0, tab.lastIndexOf('/')), page, `${tab} sits right under ${page}`);
  });
});
