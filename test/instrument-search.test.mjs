import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FACETS, parseState, pageQuery, apiQuery, toggleValue, facetOptions, pagerItems,
  totalPages, resultSummary, defaultState, formatCount,
} from '../blocks/instrument-search/query.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url)));

test('facets in the order of the contract', () => {
  assert.deepEqual(FACETS, ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturityYear']);
});

test('an empty address is the default state', () => {
  assert.deepEqual(parseState(''), defaultState());
  assert.deepEqual(defaultState(), {
    q: '',
    filters: {
      type: [], issuer: [], underlying: [], currency: [], venue: [], maturityYear: [],
    },
    sort: 'relevance',
    page: 1,
  });
});

test('filters, query, sort and page come from the address', () => {
  const state = parseState('?q=DAX+Turbo&type=Knock-out&type=Share&issuer=HSBC&maturityYear=2027&maturityYear=2028&sort=name&page=3&foo=bar');
  assert.equal(state.q, 'DAX Turbo');
  assert.deepEqual(state.filters.type, ['Knock-out', 'Share']);
  assert.deepEqual(state.filters.issuer, ['HSBC']);
  assert.deepEqual(state.filters.maturityYear, ['2027'], 'one maturity year at a time');
  assert.equal(state.sort, 'name');
  assert.equal(state.page, 3);
});

test('bad sort, page and year values fall back', () => {
  const state = parseState('?sort=price&page=-2&maturityYear=20x7');
  assert.equal(state.sort, 'relevance');
  assert.equal(state.page, 1);
  assert.deepEqual(state.filters.maturityYear, []);
  assert.equal(parseState('?page=abc').page, 1);
});

test('the address keeps only what differs from the default, and reads back the same', () => {
  assert.equal(pageQuery(defaultState()), '');
  const state = parseState('?q=SAP&type=Share&type=ETF&sort=maturity&page=2');
  const query = pageQuery(state);
  assert.equal(query, '?q=SAP&type=Share&type=ETF&sort=maturity&page=2');
  assert.deepEqual(parseState(query), state);
  assert.equal(pageQuery(parseState('?q=Turbo%20%26%20Co')), '?q=Turbo+%26+Co');
});

test('API query with offset, maturity range and limit', () => {
  const state = parseState('?q=DAX&type=Knock-out&maturityYear=2027&sort=maturity&page=3');
  assert.equal(
    apiQuery(state, { limit: 20 }),
    '/api/instruments/search?q=DAX&type=Knock-out&maturityFrom=2027-01-01&maturityTo=2027-12-31&sort=maturity&limit=20&offset=40',
  );
  assert.equal(apiQuery(defaultState(), {}), '/api/instruments/search?sort=relevance&limit=20&offset=0');
  assert.equal(apiQuery(defaultState(), { limit: 500 }), '/api/instruments/search?sort=relevance&limit=100&offset=0', 'limit capped at 100');
});

test('scope eurex pins the venue to Eurex', () => {
  const state = parseState('?venue=Xetra&q=FDAX');
  assert.equal(apiQuery(state, { scope: 'eurex' }), '/api/instruments/search?q=FDAX&venue=Eurex&sort=relevance&limit=20&offset=0');
});

test('toggling a filter value returns a new state on page 1', () => {
  const state = parseState('?type=Share&page=4');
  const added = toggleValue(state, 'type', 'ETF');
  assert.deepEqual(added.filters.type, ['Share', 'ETF']);
  assert.equal(added.page, 1);
  assert.deepEqual(state.filters.type, ['Share'], 'the old state is untouched');
  assert.deepEqual(toggleValue(added, 'type', 'Share').filters.type, ['ETF']);
  assert.deepEqual(toggleValue(state, 'maturityYear', '2027').filters.maturityYear, ['2027']);
  const year = toggleValue(toggleValue(state, 'maturityYear', '2027'), 'maturityYear', '2028');
  assert.deepEqual(year.filters.maturityYear, ['2028'], 'a new year replaces the old one');
});

test('facet options sorted by count, selected values kept even without a count', () => {
  const { facets } = fixture('instruments-search.json');
  assert.deepEqual(facetOptions(facets.type, ['Share']), [
    { value: 'Knock-out', count: 812345, selected: false },
    { value: 'Share', count: 5565, selected: true },
    { value: 'Future', count: 1234, selected: false },
  ]);
  assert.deepEqual(facetOptions({ EUR: 5 }, ['USD']), [
    { value: 'EUR', count: 5, selected: false },
    { value: 'USD', count: 0, selected: true },
  ]);
  assert.deepEqual(facetOptions(undefined, []), []);
  assert.deepEqual(facetOptions(facets.maturityYear, []).map((o) => o.value), ['2026', '2027'], 'years in order');
});

test('pages and pager', () => {
  assert.equal(totalPages(1834211, 20), 91711);
  assert.equal(totalPages(0, 20), 0);
  assert.equal(totalPages(40, 20), 2);
  assert.deepEqual(pagerItems(1, 1), [1]);
  assert.deepEqual(pagerItems(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pagerItems(1, 91711), [1, 2, 3, '…', 91711]);
  assert.deepEqual(pagerItems(50, 91711), [1, '…', 49, 50, 51, '…', 91711]);
  assert.deepEqual(pagerItems(91711, 91711), [1, '…', 91709, 91710, 91711]);
  assert.deepEqual(pagerItems(4, 9), [1, 2, 3, 4, 5, '…', 9], 'a gap of one page shows the page');
  assert.deepEqual(pagerItems(5, 9), [1, '…', 4, 5, 6, '…', 9]);
  assert.deepEqual(pagerItems(3, 9), [1, 2, 3, 4, '…', 9]);
  assert.deepEqual(pagerItems(1, 0), []);
});

test('result count and server time in the document language', () => {
  const { total, meta } = fixture('instruments-search.json');
  assert.equal(resultSummary(total, meta.tookMs, 'en'), '1,834,211 results in 87 ms');
  assert.equal(resultSummary(total, meta.tookMs, 'de'), '1.834.211 Treffer in 87 ms');
  assert.equal(resultSummary(1, 3, 'en'), '1 result in 3 ms');
  assert.equal(resultSummary(0, null, 'de'), '0 Treffer');
});

test('estimated totals and facet counts carry "ca." / "about"', () => {
  assert.equal(resultSummary(896430, 819, 'de', true), 'ca. 896.430 Treffer in 819 ms');
  assert.equal(resultSummary(896430, 819, 'en', true), 'about 896,430 results in 819 ms');
  assert.equal(resultSummary(896430, 819, 'de', false), '896.430 Treffer in 819 ms');
  assert.equal(formatCount(812345, 'de', true), 'ca. 812.345');
  assert.equal(formatCount(812345, 'en', false), '812,345');
  assert.equal(formatCount(3, 'en', true), 'about 3');
});

test('typedSearch: while typing, no search for one letter or for what is already shown', async () => {
  const { typedSearch } = await import('../blocks/instrument-search/query.js');
  assert.equal(typedSearch('s', ''), null, 'one letter waits for the next');
  assert.equal(typedSearch(' si ', ''), 'si');
  assert.equal(typedSearch('siemens', 'siemens'), null, 'unchanged');
  assert.equal(typedSearch('siemens ', 'siemens'), null);
  assert.equal(typedSearch('', 'siemens'), '', 'a cleared field shows everything again');
  assert.equal(typedSearch('7', 'dax'), null);
  assert.equal(typedSearch('71', 'dax'), '71');
});
