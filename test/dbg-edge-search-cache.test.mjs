import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchKey } from '../tools/workers/dbg-edge/src/api/search-cache.js';

const key = (query) => searchKey(new URL(`https://deutsche-boerse.goeslive.today/api/instruments/search${query}`));

test('searchKey: the same search typed differently is one key', () => {
  assert.equal(key('?q=Siemens'), key('?q=%20siemens%20'));
  assert.equal(key('?q=turbo%20DAX'), key('?q=turbo+dax&sort=relevance&limit=20&offset=0'), 'defaults spelled out or not');
  assert.equal(key('?q=dax&type=Knock-out&type=Optionsschein'), key('?type=Optionsschein&q=dax&type=Knock-out'), 'filter order');
  assert.equal(key('?q=turbo%20d'), key('?q=turbo'), 'a letter after a word is not searched (ftsQuery)');
  assert.equal(key(''), key('?q='), 'no words');
});

test('searchKey: what changes the answer changes the key', () => {
  const base = key('?q=dax');
  ['?q=dax&offset=20', '?q=dax&limit=50', '?q=dax&sort=name', '?q=dax&venue=Xetra', '?q=dax&scope=eurex',
    '?q=dax&maturityFrom=2027-01-01', '?q=dax%20long', '?q=daxx'].forEach((q) => assert.notEqual(key(q), base, q));
});

test('searchKey: ISIN and WKN searches are not cached (cheap, and what an import checks right after)', () => {
  assert.equal(key('?q=DE0007164600'), null);
  assert.equal(key('?q=de0007164600'), null);
  assert.equal(key('?q=716460'), null);
  assert.equal(key('?q=A0RPWH'), null);
  assert.notEqual(key('?q=siemens'), null);
});
