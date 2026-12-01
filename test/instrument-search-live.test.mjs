import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FACETS, facetOptions, resultSummary, totalPages, pagerItems,
} from '../blocks/instrument-search/query.js';

// Real answer of /api/instruments/search?q=DAX&type=Knock-out&limit=5, saved on 30 Nov 2026
// (field synthetic renamed testData and the new source text, as the Worker answers since order 52).
const data = JSON.parse(readFileSync(new URL('./fixtures/api/instruments-search-live.json', import.meta.url)));

test('live answer has the fields the instrument-search block shows', () => {
  assert.ok(data.total > 0);
  data.items.forEach((item) => {
    ['isin', 'name', 'type', 'currency', 'venue', 'testData'].forEach((key) => assert.ok(key in item, key));
  });
  assert.deepEqual(Object.keys(data.facets).sort(), [...FACETS].sort());
});

test('live facets turn into options with counts', () => {
  const types = facetOptions(data.facets.type, ['Knock-out'], 'type');
  assert.equal(types.find((o) => o.value === 'Knock-out').selected, true);
  types.slice(1).forEach((o, i) => assert.ok(o.count <= types[i].count));
  const years = facetOptions(data.facets.maturityYear, [], 'maturityYear').map((o) => o.value);
  assert.deepEqual(years, [...years].sort());
});

test('live total, time and pager', () => {
  assert.match(resultSummary(data.total, data.meta.tookMs, 'en'), /^[\d,]+ results? in \d+ ms$/);
  const pages = totalPages(data.total, 20);
  assert.equal(pagerItems(1, pages).at(-1), pages);
});
