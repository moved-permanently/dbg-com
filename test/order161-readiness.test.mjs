/* order 161: readiness lines: the import plans (the sheet read by the runner in the last minutes, the four connectors registered, no invalid row) and the Eurex product count of the product search */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importPlansVerdict, eurexProductsVerdict, EUREX_PRODUCTS_FLOOR } from '../tools/smoke/checks.mjs';

const NOW = Date.parse('2026-12-03T08:00:30Z');
const connectors = [{ name: 'csv', ready: true }, { name: 'xls', ready: false }, { name: 'zip-csv', ready: true }, { name: 'pdf-as-is', ready: false }];
const minute = (over = {}) => ({
  at: '2026-12-03T08:00:00.000Z', plans: 5, active: 4, invalid: 0, ran: 1, due: 1, waiting: 0, ms: 900, subrequests: 9, longestDueMs: 0, ...over,
});

test('importPlansVerdict: the sheet read this minute, the four connectors registered; invalid rows WARN; no recent minute FAIL', () => {
  const ok = importPlansVerdict({ connectors, targets: ['eurex-products', 'noop'], minutes: [minute()] }, NOW);
  assert.equal(ok.status, 'OK');
  assert.match(ok.detail, /5 plans read \(4 active\), connectors csv, xls \(order 162\), zip-csv, pdf-as-is \(order 162\); last minute: 1 run, 0 waiting, 9 subrequests/);
  assert.equal(importPlansVerdict({ connectors, minutes: [minute({ invalid: 2 })] }, NOW).status, 'WARN');
  assert.equal(importPlansVerdict({ connectors, minutes: [minute({ at: '2026-12-03T07:50:00.000Z' })] }, NOW).status, 'FAIL', 'no minute for 10 minutes: the runner stopped');
  assert.equal(importPlansVerdict({ connectors: connectors.slice(0, 2), minutes: [minute()] }, NOW).status, 'FAIL', 'a connector missing');
  assert.equal(importPlansVerdict({ connectors, minutes: [minute({ plans: 0 })] }, NOW).status, 'FAIL', 'no rows read');
  assert.equal(importPlansVerdict(null, NOW).status, 'FAIL');
});

test('eurexProductsVerdict: at least the floor of Eurex rows in the product search', () => {
  assert.equal(EUREX_PRODUCTS_FLOOR, 3000);
  assert.equal(eurexProductsVerdict(3060).status, 'OK');
  assert.match(eurexProductsVerdict(3060).detail, /3,060 Eurex products/);
  assert.equal(eurexProductsVerdict(2500).status, 'FAIL');
  assert.equal(eurexProductsVerdict(null).status, 'FAIL');
});
