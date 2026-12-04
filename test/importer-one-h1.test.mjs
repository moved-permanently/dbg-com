import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneH1, sameTitle } from '../tools/importer/lib/one-h1.js';

// order 205: a page has one h1, its title. Further down in the text a heading that repeats the
// title is dropped; any other h1 there becomes an h2. Headings as { level, text } in page order;
// the answer per heading: 'keep', 'drop' or the new level. Invented headings only.
const h = (level, text) => ({ level, text });

test('oneH1: the first h1 stays; a later heading that repeats it is dropped', () => {
  const title = 'Testdaten: Wie unsere Teams Engagement mit Leben füllen';
  assert.deepEqual(oneH1([h(1, title), h(2, 'Frankfurt'), h(1, title), h(2, 'Prag')]), ['keep', 'keep', 'drop', 'keep']);
  // also when it comes as another level, with other spaces or case
  assert.deepEqual(oneH1([h(1, title), h(2, ` ${title.toUpperCase()} `), h(3, 'Leipzig')]), ['keep', 'drop', 'keep']);
});

test('oneH1: any other h1 in the text becomes an h2', () => {
  assert.deepEqual(oneH1([h(1, 'Testdaten Seite'), h(2, 'Teil A'), h(1, 'Teil B'), h(3, 'Unterpunkt')]), ['keep', 'keep', 2, 'keep']);
});

test('oneH1: headings before the h1 and pages without an h1 are left alone', () => {
  assert.deepEqual(oneH1([h(2, 'Testdaten'), h(1, 'Titel'), h(2, 'Titel')]), ['keep', 'keep', 'drop']);
  assert.deepEqual(oneH1([h(2, 'A'), h(3, 'B')]), ['keep', 'keep']);
  assert.deepEqual(oneH1([]), []);
});

test('sameTitle: whitespace (also no-break and zero-width spaces) and case do not count', () => {
  assert.equal(sameTitle('Social  Days:​ Testdaten', 'social days: testdaten'), true);
  assert.equal(sameTitle('Testdaten', 'Testdaten 2026'), false);
  assert.equal(sameTitle('', ''), false, 'an empty heading repeats nothing');
});

test('oneH1: a heading in a block that repeats the title is the block\'s own and stays (an h1 there becomes an h2)', () => {
  const title = 'Testdaten Vorstand';
  const b = (level, text) => ({ level, text, inBlock: true });
  assert.deepEqual(oneH1([h(1, title), b(2, title), b(1, title), h(2, title)]), ['keep', 'keep', 2, 'drop']);
});
