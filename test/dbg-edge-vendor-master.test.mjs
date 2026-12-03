import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  masterFromRows, productsFromRows, pairsFromRows, vendorDirectory,
} from '../tools/workers/dbg-edge/src/import/vendors.js';

// order 198: plan 187, the market data vendor master (<HHMMSS>_187_vendor.csv: ID, ID_P_CONTRACT,
// NAME, URL, STRASSE_POSTFACH, PLZ_ORT, PLZ_LAND, PHONE, FAX). One row per vendor and contract:
// an ID can come twice with different contracts, a contract can belong to several vendors, the
// pair is unique, the rows of one ID carry the same name and address. Every text field is
// trimmed. One bad row refuses the file. Invented rows (Testdaten).
const row = (id, contract, name, extra = {}) => ({
  id, contract, name, url: '', street: 'Teststraße 1', city: '60311 Frankfurt am Main', country: 'Germany', phone: '', fax: '', ...extra,
});

test('masterFromRows: one vendor per ID with its contracts, text trimmed, empty fields null', () => {
  const m = masterFromRows([
    row('7001', '501', 'Alpha Testdaten GmbH '),
    row('7001', '502', 'Alpha Testdaten GmbH'),
    row('7002', '501', ' Beta Testdaten AG', { url: ' https://example.invalid/beta ', phone: '+49 69 0000 0', fax: '' }),
  ]);
  assert.deepEqual(m, [
    {
      id: 7001, name: 'Alpha Testdaten GmbH', url: null, street: 'Teststraße 1', city: '60311 Frankfurt am Main', country: 'Germany', phone: null, fax: null, contracts: [501, 502],
    },
    {
      id: 7002, name: 'Beta Testdaten AG', url: 'https://example.invalid/beta', street: 'Teststraße 1', city: '60311 Frankfurt am Main', country: 'Germany', phone: '+49 69 0000 0', fax: null, contracts: [501],
    },
  ]);
});

test('masterFromRows: a bad row refuses the file and names the row', () => {
  assert.throws(() => masterFromRows([row('70x', '1', 'A')]), /row 2: ID "70x" is no number/);
  assert.throws(() => masterFromRows([row('7001', 'K-1', 'A')]), /row 2: ID_P_CONTRACT "K-1" is no number/);
  assert.throws(() => masterFromRows([row('7001', '1', 'A'), row('7002', '1', '  ')]), /row 3: NAME is empty/);
  assert.throws(() => masterFromRows([row('7001', '1', 'A'), row('7001', '1', 'A')]), /row 3: ID 7001 with contract 1 is there twice/);
  assert.throws(() => masterFromRows([row('7001', '1', 'A'), row('7001', '2', 'B')]), /row 3: ID 7001 has another NAME than row 2/);
  assert.throws(
    () => masterFromRows([row('7001', '1', 'A'), row('7002', '1', 'C'), row('7001', '2', 'A', { city: '10115 Berlin' })]),
    /row 4: ID 7001 has another PLZ_ORT than row 2/,
  );
  assert.throws(() => masterFromRows([row('7001', '1', 'A'), row('7001', '2', 'A', { street: 'Testweg 2' })]), /STRASSE_POSTFACH/);
  assert.throws(() => masterFromRows([row('7001', '1', 'A'), row('7001', '2', 'A', { country: 'Austria' })]), /PLZ_LAND/);
  // a trailing blank is no difference
  assert.equal(masterFromRows([row('7001', '1', 'A '), row('7001', '2', ' A', { city: ' 60311 Frankfurt am Main ' })]).length, 1);
});

const products = productsFromRows([
  { id: '101', name: 'Testbörse Level 1/Real-time', sort: '1' },
  { id: '102', name: 'Testbörse Level 1/Delayed', sort: '2' },
  { id: '103', name: 'Testindizes/Real-time', sort: '3' },
]);
const pairs = pairsFromRows([
  { vendor: '7001', product: '101' }, { vendor: '7001', product: '102' },
  { vendor: '7002', product: '103' },
  { vendor: '7003', product: '101' }, { vendor: '7003', product: '102' }, { vendor: '7003', product: '103' },
  { vendor: '7004', product: '103' },
]);
const publicVendors = [
  {
    name: 'Public Alpha Testdaten', city: '1 Public', products: ['Testbörse Level 1/Real-time', 'Testbörse Level 1/Delayed'], url: 'https://example.invalid/pa',
  },
  {
    name: 'Public Gamma Testdaten', city: '3 Public', products: ['Testbörse Level 1/Real-time', 'Testbörse Level 1/Delayed', 'Testindizes/Real-time'], url: 'https://example.invalid/pg',
  },
];
const master = masterFromRows([
  row('7001', '501', 'Alpha Testdaten GmbH', { phone: '+49 69 1' }),
  row('7002', '501', 'Beta Testdaten AG'),
  row('7002', '502', 'Beta Testdaten AG'),
  row('7009', '503', 'Omega Testdaten SE'),
]);

test('vendorDirectory: names from the master first, the public match as fallback, else none', () => {
  const d = vendorDirectory({
    products, pairs, publicVendors, master,
  });
  const by = new Map(d.vendors.map((v) => [v.id, v]));
  assert.equal(by.get(7001).name, 'Alpha Testdaten GmbH', 'the master wins over the public match');
  assert.equal(by.get(7001).nameSource, 'master');
  assert.equal(by.get(7001).street, 'Teststraße 1');
  assert.equal(by.get(7001).phone, '+49 69 1');
  assert.deepEqual(by.get(7001).contracts, [501]);
  assert.equal(by.get(7002).nameSource, 'master');
  assert.deepEqual(by.get(7002).contracts, [501, 502]);
  assert.equal(by.get(7003).name, 'Public Gamma Testdaten');
  assert.equal(by.get(7003).nameSource, 'public');
  assert.equal(by.get(7003).match, 'exact');
  assert.deepEqual(by.get(7003).contracts, []);
  assert.equal(by.get(7004).name, null);
  assert.equal(by.get(7004).nameSource, 'none');
  assert.ok(by.get(7004).reason);
});

test('vendorDirectory: a master vendor without products is listed without products', () => {
  const d = vendorDirectory({
    products, pairs, publicVendors, master,
  });
  const omega = d.vendors.find((v) => v.id === 7009);
  assert.equal(omega.name, 'Omega Testdaten SE');
  assert.deepEqual(omega.products, []);
  assert.equal(omega.nameSource, 'master');
  assert.deepEqual(d.counts, {
    vendors: 5, named: 4, fromMaster: 3, fromPublic: 1, products: 3, pairs: 7, contracts: 3,
  });
});

test('vendorDirectory: without a master the list is as before (public names only)', () => {
  const d = vendorDirectory({ products, pairs, publicVendors });
  assert.equal(d.vendors.length, 4);
  assert.equal(d.vendors.find((v) => v.id === 7001).name, 'Public Alpha Testdaten');
  assert.equal(d.vendors.find((v) => v.id === 7001).nameSource, 'public');
  assert.equal(d.counts.fromMaster, 0);
  assert.equal(d.counts.named, 2);
});
