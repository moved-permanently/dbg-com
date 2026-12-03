import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  letterOf, filterVendors, pageOf, listState, listSearch, productGroups, detailHref, PER_PAGE,
} from '../blocks/vendor-list/list.js';

// order 162: the vendor list block, as the public list of Market Data + Services works: A to Z,
// a search, the Product facet with a vendor count per product, 10/25/50/All per page; the state
// in the address. Vendors from GET /api/vendors; invented ones (Testdaten).
const vendors = [
  { id: 1, name: 'Alpha Testdaten GmbH', slug: 'alpha-testdaten-gmbh-1', city: '60311 Frankfurt', country: 'Germany', products: [101, 102] },
  { id: 2, name: 'Ärzte Testdaten AG', slug: 'aerzte-testdaten-ag-2', city: '10115 Berlin', country: 'Germany', products: [101] },
  { id: 3, name: 'beta testdaten SE', slug: 'beta-testdaten-se-3', city: 'Wien', country: 'Austria', products: [103] },
  { id: 4, name: '3D Testdaten Ltd', slug: '3d-testdaten-ltd-4', city: 'London', country: 'United Kingdom', products: [103] },
  { id: 41204, name: null, slug: 'vendor-41204', reason: '3 public vendors have these products', products: [102] },
];
const products = [
  { id: 101, name: 'Testbörse Level 1/Real-time', family: 'Testbörse Level 1', access: 'Real-time', vendors: 2 },
  { id: 102, name: 'Testbörse Level 1/Delayed', family: 'Testbörse Level 1', access: 'Delayed', vendors: 2 },
  { id: 103, name: 'Testindizes/Real-time', family: 'Testindizes', access: 'Real-time', vendors: 2 },
];

test('letterOf: the first letter of the name, umlauts as their base letter; digits and numbers #', () => {
  assert.deepEqual(vendors.map(letterOf), ['A', 'A', 'B', '#', '#']);
});

test('filterVendors: letter, search (name, number, city, country) and product together', () => {
  assert.deepEqual(filterVendors(vendors, { letter: 'A' }).map((v) => v.id), [1, 2]);
  assert.deepEqual(filterVendors(vendors, { q: 'aerzte' }).map((v) => v.id), [2], 'umlauts folded both ways');
  assert.deepEqual(filterVendors(vendors, { q: 'ärzte' }).map((v) => v.id), [2]);
  assert.deepEqual(filterVendors(vendors, { q: 'wien' }).map((v) => v.id), [3]);
  assert.deepEqual(filterVendors(vendors, { q: '41204' }).map((v) => v.id), [41204]);
  assert.deepEqual(filterVendors(vendors, { product: 102 }).map((v) => v.id), [1, 41204]);
  assert.deepEqual(filterVendors(vendors, { letter: 'A', product: 102 }).map((v) => v.id), [1]);
  assert.deepEqual(filterVendors(vendors, {}).length, 5);
});

test('pageOf: 10, 25, 50 or all per page; the page kept within the list', () => {
  const many = Array.from({ length: 23 }, (_, i) => i);
  assert.deepEqual(pageOf(many, { page: 3, per: 10 }), { items: [20, 21, 22], page: 3, pages: 3 });
  assert.deepEqual(pageOf(many, { page: 9, per: 10 }).page, 3);
  assert.deepEqual(pageOf(many, { page: 1, per: 'all' }), { items: many, page: 1, pages: 1 });
  assert.deepEqual(pageOf([], { page: 1, per: 10 }), { items: [], page: 1, pages: 1 });
  assert.deepEqual(PER_PAGE, [10, 25, 50, 'all']);
});

test('listState and listSearch: the state in the address, defaults left out', () => {
  assert.deepEqual(listState('?q=beta&letter=B&product=103&per=25&page=2'), {
    q: 'beta', letter: 'B', product: 103, per: 25, page: 2,
  });
  assert.deepEqual(listState('?letter=x&per=7&page=-1&product=abc'), {
    q: '', letter: '', product: null, per: 10, page: 1,
  });
  assert.deepEqual(listState('?per=all&letter=%23').per, 'all');
  assert.equal(listState('?letter=%23').letter, '#');
  assert.equal(listSearch({
    q: '', letter: '', product: null, per: 10, page: 1,
  }), '');
  assert.equal(listSearch({
    q: 'beta testdaten', letter: 'B', product: 103, per: 'all', page: 2,
  }), '?q=beta+testdaten&letter=B&product=103&per=all&page=2');
});

test('productGroups: the products by family in the list\'s order, each with its vendor count', () => {
  assert.deepEqual(productGroups(products), [
    { family: 'Testbörse Level 1', products: [{ id: 101, label: 'Real-time', count: 2 }, { id: 102, label: 'Delayed', count: 2 }] },
    { family: 'Testindizes', products: [{ id: 103, label: 'Real-time', count: 2 }] },
  ]);
});

test('detailHref: the vendor page with the vendor in the address', () => {
  assert.equal(detailHref('/dbg-en/markets-services/ps-market-data/vendorlist', vendors[0]), '/dbg-en/markets-services/ps-market-data/vendorlist/vendor?vendor=alpha-testdaten-gmbh-1');
  assert.equal(detailHref('/dbg-de/maerkte-services/ps-marktdaten/vendorlist/', vendors[4]), '/dbg-de/maerkte-services/ps-marktdaten/vendorlist/vendor?vendor=vendor-41204');
});
