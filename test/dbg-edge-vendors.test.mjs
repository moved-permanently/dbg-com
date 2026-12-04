import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  productsFromRows, pairsFromRows, productAccess, matchVendors, vendorDirectory, vendorSlug,
} from '../tools/workers/dbg-edge/src/import/vendors.js';

// order 162: the market data vendor list from two files of DBG's Import Center: plan 367
// (<time>_367_iproduct.csv: ID, IPRODUCT, SORTORDER) and plan 250 (<time>_250_ip_vendorlist.csv:
// ID_VENDOR, ID_IPRODUCT). The vendor file has numbers only; a number gets a name from the public
// vendor pages when its product set matches exactly one public vendor. Invented rows (Testdaten).

const products = productsFromRows([
  { id: '101', name: 'Testbörse Level 1/Real-time', sort: '1' },
  { id: '102', name: 'Testbörse Level 1/Delayed', sort: '2' },
  { id: '103', name: 'Testindizes/Real-time', sort: '3' },
  { id: '104', name: 'Testindizes/Member Connection', sort: '4' },
  { id: '105', name: 'Testindizes/Musterfeed GmbH', sort: '5' },
]);
const pairs = pairsFromRows([
  { vendor: '7001', product: '101' }, { vendor: '7001', product: '102' },
  { vendor: '7002', product: '101' }, { vendor: '7002', product: '103' },
  { vendor: '7003', product: '105' },
  { vendor: '7004', product: '104' }, { vendor: '7005', product: '104' },
  { vendor: '7006', product: '101' }, { vendor: '7006', product: '999' },
  { vendor: '7001', product: '101' },
]);
const publicVendors = [
  { name: 'Alpha Testdaten GmbH', city: '60311 Frankfurt', products: ['Testbörse Level 1/Real-time', 'Testbörse Level 1/Delayed'] },
  { name: 'Beta Testdaten AG', products: ['Testbörse Level 1/Real-time', 'Testindizes/Real-time'] },
  { name: 'Gamma Testdaten SE', products: ['Testindizes/Real-time', 'Testbörse Level 1/Real-time'] },
  { name: 'Delta Testdaten Ltd', products: ['Testindizes/Member Connection'] },
];

test('productsFromRows: numbers, names and order; a bad row refuses the file', () => {
  assert.deepEqual(products[0], {
    id: 101, name: 'Testbörse Level 1/Real-time', sort: 1, family: 'Testbörse Level 1', access: 'Real-time',
  });
  assert.throws(() => productsFromRows([{ id: 'x', name: 'A', sort: '1' }]), /row 2: ID "x" is no number/);
  assert.throws(() => productsFromRows([{ id: '1', name: 'A' }, { id: '1', name: 'B' }]), /row 3: ID 1 is there twice/);
  assert.throws(() => productsFromRows([{ id: '1', name: '  ' }]), /row 2: IPRODUCT is empty/);
  assert.equal(productsFromRows([{ id: '9', name: 'B', sort: '' }])[0].sort, null);
});

test('pairsFromRows: numbers only, each pair once, sorted', () => {
  assert.equal(pairs.length, 9);
  assert.deepEqual(pairs[0], { vendor: 7001, product: 101 });
  assert.throws(() => pairsFromRows([{ vendor: 'ARIVA', product: '1' }]), /row 2: ID_VENDOR "ARIVA" is no number/);
  assert.throws(() => pairsFromRows([{ vendor: '1', product: '' }]), /row 2: ID_IPRODUCT "" is no number/);
});

test('productAccess: the part after the last slash says how the product is delivered', () => {
  assert.deepEqual(productAccess('Xetra® Ultra Level 2/Real-time'), { family: 'Xetra® Ultra Level 2', access: 'Real-time' });
  assert.deepEqual(productAccess('Testindizes/Musterfeed GmbH'), { family: 'Testindizes', access: 'Musterfeed GmbH' });
  assert.deepEqual(productAccess('Webhosting'), { family: 'Webhosting', access: null });
});

test('matchVendors: a name only for a product set that exactly one public vendor has, else why', () => {
  const m = matchVendors(pairs, products, publicVendors);
  assert.equal(m.get(7001).name, 'Alpha Testdaten GmbH');
  assert.equal(m.get(7001).match, 'exact');
  assert.equal(m.get(7002).name, null);
  assert.equal(m.get(7002).match, 'ambiguous');
  assert.match(m.get(7002).reason, /2 public vendors .*Beta Testdaten AG, Gamma Testdaten SE/);
  assert.equal(m.get(7003).match, 'none');
  assert.match(m.get(7003).reason, /no public vendor/);
  assert.equal(m.get(7004).match, 'shared');
  assert.match(m.get(7004).reason, /vendor numbers 7004, 7005 .*Delta Testdaten Ltd/);
  assert.equal(m.get(7005).name, null);
  assert.equal(m.get(7006).match, 'unknown-product');
  assert.match(m.get(7006).reason, /product 999/);
});

test('vendorDirectory: products with vendor counts, vendors named or numbered, A to Z', () => {
  const d = vendorDirectory({ products, pairs, publicVendors });
  assert.deepEqual(d.products.map((p) => [p.id, p.vendors]), [
    [101, 3], [102, 1], [103, 1], [104, 2], [105, 1],
  ]);
  assert.equal(d.vendors.length, 6);
  assert.equal(d.vendors[0].name, 'Alpha Testdaten GmbH');
  assert.equal(d.vendors[0].city, '60311 Frankfurt');
  assert.equal(d.vendors[0].slug, 'alpha-testdaten-gmbh-7001');
  assert.deepEqual(d.vendors[0].products, [101, 102]);
  assert.equal(d.vendors[1].name, null);
  assert.equal(d.vendors[1].slug, 'vendor-7002');
  // order 198: the counts say where the names come from (no vendor master here) and the contracts
  assert.deepEqual(d.counts, {
    vendors: 6, named: 1, fromMaster: 0, fromPublic: 1, products: 5, pairs: 9, contracts: 0,
  });
});

test('vendorSlug: the name in lower case with dashes, then the number', () => {
  assert.equal(vendorSlug('ARIVA.DE AG', 1739678), 'ariva-de-ag-1739678');
  assert.equal(vendorSlug('Börse Stuttgart GmbH', 12), 'boerse-stuttgart-gmbh-12');
  assert.equal(vendorSlug(null, 7002), 'vendor-7002');
});

// order 162b: DBG's real product file has SORTORDER values of 12 to 14 digits (most 13 or 14);
// numbers up to 15 digits stay safe integers (below 2^53) and are read, 16 digits are refused
test('productsFromRows and pairsFromRows: numbers of up to 15 digits, 16 refused', () => {
  const p = productsFromRows([
    { id: '123456789', name: 'Testbörse Level 1/Real-time', sort: '1234567890123' },
    { id: '987654321', name: 'Testbörse Level 1/Delayed', sort: '12345678901234' },
    { id: '555', name: 'Testindizes/Real-time', sort: '999999999999999' },
  ]);
  assert.deepEqual(p.map((x) => x.sort), [1234567890123, 12345678901234, 999999999999999]);
  assert.ok(p.every((x) => Number.isSafeInteger(x.sort)));
  assert.equal(p[0].id, 123456789);
  assert.throws(() => productsFromRows([{ id: '1', name: 'A', sort: '1234567890123456' }]), /row 2: SORTORDER "1234567890123456" is no number/);
  assert.throws(() => productsFromRows([{ id: '1234567890123456', name: 'A', sort: '1' }]), /row 2: ID "1234567890123456" is no number/);
  assert.deepEqual(pairsFromRows([{ vendor: '123456789012345', product: '12345678901234' }]), [{ vendor: 123456789012345, product: 12345678901234 }]);
  assert.throws(() => pairsFromRows([{ vendor: '1234567890123456', product: '1' }]), /ID_VENDOR "1234567890123456" is no number/);
});
