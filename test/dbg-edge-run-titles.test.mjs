import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  xetraTitle, eurexTitle, announcementTitle, demoFeedTitle, readOnlyTitle, vendorProductsTitle, vendorPairsTitle,
  vendorMasterTitle,
} from '../tools/workers/dbg-edge/src/import/run-titles.js';

// order 168c: a count follows the language of the sentence it sits in, not the page around it.
// The Xetra, Eurex, plan 9600, demo feed and read-only plan lines are German sentences (3.060
// geprüft, as before order 168b); the vendor list's lines are English (2,603).
test('the German run lines write German counts', () => {
  assert.equal(xetraTitle('2026-12-01', {
    checked: 5557, added: 1200, changed: 0, removed: 1,
  }), 'Xetra-Instrumentliste vom 01.12.2026: 5.557 geprüft, 1.200 neu, 0 geändert, 1 entfernt');
  assert.equal(eurexTitle('www.eurex.com', {
    checked: 3060, added: 1, changed: 1000, removed: 0,
  }), 'Eurex-Produktliste (www.eurex.com): 3.060 geprüft, 1 neu, 1.000 geändert, 0 entfernt');
  assert.equal(announcementTitle('Investor Relations: Mitteilungen', {
    run: 25, copied: 1204, total: 1999, exists: 1,
  }), 'Investor Relations: Mitteilungen: 25 Mitteilungen übernommen, 1.204 von 1.999 (1 schon vorhanden)');
  assert.equal(announcementTitle('P', {
    run: 0, copied: 0, total: 0, exists: 0,
  }), 'P: 0 Mitteilungen übernommen, 0 von 0');
  assert.equal(demoFeedTitle(1), '1 Instrument (Demo-Feed)');
  assert.equal(demoFeedTitle(1500), '1.500 Instrumente (Demo-Feed)');
  assert.equal(readOnlyTitle('Testdaten: Datei-Drop (CSV)', 2603), 'Testdaten: Datei-Drop (CSV): 2.603 Zeilen gelesen (nichts geschrieben)');
});

test('the English run lines write English counts', () => {
  assert.equal(vendorProductsTitle(1950), 'Vendor list: 1,950 information products');
  assert.equal(vendorPairsTitle(129, 2603), 'Vendor list: 129 vendors, 2,603 vendor products');
  assert.equal(vendorPairsTitle(1, 1), 'Vendor list: 1 vendor, 1 vendor product');
});

// order 198: plan 187, the vendor master: vendors and their contracts
test('vendorMasterTitle: the vendors and the contracts of the vendor master', () => {
  assert.equal(vendorMasterTitle(136, 120), 'Vendor master: 136 vendors, 120 contracts');
  assert.equal(vendorMasterTitle(1, 1), 'Vendor master: 1 vendor, 1 contract');
  assert.equal(vendorMasterTitle(1500, 2000), 'Vendor master: 1,500 vendors, 2,000 contracts');
});
