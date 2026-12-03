import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showcaseVendorFiles, showcaseMasterFile } from '../tools/workers/dbg-edge/src/import/showcase-files.js';
import { publicVendors } from '../tools/workers/dbg-edge/src/import/mds-public.js';

// order 162: the showcase's two vendor list files in DBG's format, built from the public vendor
// list (no DBG file is used): <HHMMSS>_367_iproduct.csv and <HHMMSS+1>_250_ip_vendorlist.csv, ";"
// separated, Windows-1252, invented product and vendor numbers (Testdaten), vendors without
// products left out. GET /api/import/sample/vendor-products and .../vendor-pairs hand them out
// for the file drop.
const dec = (bytes) => new TextDecoder('windows-1252').decode(bytes);
const small = [
  { name: 'Alpha Testdaten GmbH', url: 'https://example.invalid/a-1', products: ['Testbörse® Level 1/Delayed', 'Testbörse® Level 1/Real-time'] },
  { name: 'Beta Testdaten AG', url: 'https://example.invalid/b-2', products: ['Testindizes/Real-time'] },
  { name: 'Gamma Testdaten SE', url: 'https://example.invalid/c-3', products: [] },
];

test('showcaseVendorFiles: DBG\'s file names, headers and separator, Windows-1252', () => {
  const f = showcaseVendorFiles(small, '091500');
  assert.equal(f.products.name, '091500_367_iproduct.csv');
  assert.equal(f.pairs.name, '091501_250_ip_vendorlist.csv');
  assert.ok(f.products.bytes.includes(0xae), '® is the single byte AE');
  const lines = dec(f.products.bytes).trim().split('\r\n');
  assert.equal(lines[0], 'ID;IPRODUCT;SORTORDER');
  assert.deepEqual(lines.slice(1).map((l) => l.split(';').slice(1)), [
    ['Testbörse® Level 1/Real-time', '1'], ['Testbörse® Level 1/Delayed', '2'], ['Testindizes/Real-time', '3'],
  ], 'families A to Z, Real-time before Delayed');
  const pairs = dec(f.pairs.bytes).trim().split('\r\n');
  assert.equal(pairs[0], 'ID_VENDOR;ID_IPRODUCT');
  assert.equal(pairs.length - 1, 3, 'a vendor without products is left out');
});

test('showcaseVendorFiles: invented numbers, the same every time, not in the names\' order', () => {
  const a = showcaseVendorFiles(small, '091500');
  const b = showcaseVendorFiles(small, '120000');
  assert.deepEqual(a.products.bytes, b.products.bytes);
  const ids = dec(a.products.bytes).trim().split('\r\n').slice(1)
    .map((l) => Number(l.split(';')[0]));
  assert.ok(ids.every((id) => id > 3000 && id < 4000));
  assert.equal(new Set(ids).size, ids.length);
  const vendors = new Set(dec(a.pairs.bytes).trim().split('\r\n').slice(1)
    .map((l) => Number(l.split(';')[0])));
  assert.ok([...vendors].every((id) => id > 41000 && id < 50000));
});

test('showcaseVendorFiles: the public list gives 195 products and 129 vendors', () => {
  const f = showcaseVendorFiles(publicVendors(), '091500');
  assert.equal(dec(f.products.bytes).trim().split('\r\n').length - 1, 195);
  const vendors = new Set(dec(f.pairs.bytes).trim().split('\r\n').slice(1)
    .map((l) => l.split(';')[0]));
  assert.equal(vendors.size, 129);
  assert.throws(() => showcaseVendorFiles(small, '9:15'), /HHMMSS/);
});

// order 198: the showcase's vendor master (plan 187) next to the two files above:
// <HHMMSS>_187_vendor.csv, ";" and Windows-1252, names and addresses from the public vendor
// pages, the same invented vendor numbers as the 250 file, invented contract numbers; some vendors
// on two contracts, some contracts shared; every vendor of the public list, also those without
// products
test('showcaseMasterFile: DBG\'s name, header and separator; the 250 file\'s vendor numbers', () => {
  const m = showcaseMasterFile(small, '091502');
  assert.equal(m.name, '091502_187_vendor.csv');
  const lines = dec(m.bytes).trim().split('\r\n');
  assert.equal(lines[0], 'ID;ID_P_CONTRACT;NAME;URL;STRASSE_POSTFACH;PLZ_ORT;PLZ_LAND;PHONE;FAX');
  const ids = new Set(lines.slice(1).map((l) => Number(l.split(';')[0])));
  const pairIds = new Set(dec(showcaseVendorFiles(small, '091500').pairs.bytes).trim().split('\r\n').slice(1)
    .map((l) => Number(l.split(';')[0])));
  pairIds.forEach((id) => assert.ok(ids.has(id), `vendor ${id} of the 250 file is in the master`));
  assert.equal(ids.size, 3, 'the vendor without products is in the master too');
  assert.throws(() => showcaseMasterFile(small, '24:00'), /HHMMSS/);
});

test('showcaseMasterFile: the public list gives every vendor, some on two contracts, some contracts shared', () => {
  const m = showcaseMasterFile(publicVendors(), '091502');
  const rows = dec(m.bytes).trim().split('\r\n').slice(1)
    .map((l) => l.split(';'));
  const ids = new Map();
  const contracts = new Map();
  rows.forEach(([id, c]) => {
    ids.set(id, (ids.get(id) || 0) + 1);
    contracts.set(c, (contracts.get(c) || 0) + 1);
  });
  assert.equal(ids.size, 136);
  assert.ok([...ids.values()].some((n) => n === 2), 'a vendor on two contracts');
  assert.ok([...contracts.values()].some((n) => n > 1), 'a contract shared');
  assert.equal(new Set(rows.map(([id, c]) => `${id}:${c}`)).size, rows.length, 'each pair once');
  assert.ok(rows.every((r) => r.length === 9 && /^\d+$/.test(r[0]) && /^\d+$/.test(r[1]) && r[2].trim()));
  assert.ok(rows.some((r) => r[2] !== r[2].trim()), 'a name ending in a blank, as DBG\'s file has');
  const pairs = dec(showcaseVendorFiles(publicVendors(), '091500').pairs.bytes).trim().split('\r\n').slice(1)
    .map((l) => l.split(';')[0]);
  assert.ok(pairs.every((id) => ids.has(id)), 'every vendor number of the 250 file');
});
