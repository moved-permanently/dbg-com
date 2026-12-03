import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  vendorListVerdict, suspensionsVerdict, VENDORS_FLOOR,
} from '../tools/smoke/checks.mjs';

// order 162: readiness lines for the Import Center's new plans: the vendor list (vendor count),
// the suspension list (read, its date) and the daily notice PDF (its date). Before the first
// files are dropped the lines WARN, so the scheduled checks raise no alert for missing data.
const NOW = Date.parse('2026-12-03T10:00:00Z');

test('vendorListVerdict: the vendor count with how many are named; nothing dropped yet WARN', () => {
  assert.deepEqual(vendorListVerdict({
    counts: {
      vendors: 129, named: 60, products: 195, pairs: 2603,
    },
    sources: { files: [{}, {}] },
  }), {
    status: 'OK', detail: '129 vendors (60 named: 0 from the vendor master, 60 from the public vendor list), 195 products, 2,603 vendor products',
  });
  assert.equal(vendorListVerdict({
    counts: {
      vendors: 0, named: 0, products: 0, pairs: 0,
    },
    sources: { files: [] },
  }).status, 'WARN');
  assert.match(vendorListVerdict({ counts: { vendors: 0 }, sources: { files: [] } }).detail, /not been dropped/);
  const few = vendorListVerdict({
    counts: {
      vendors: 12, named: 3, products: 20, pairs: 40,
    },
    sources: { files: [{}, {}] },
  });
  assert.equal(few.status, 'FAIL');
  assert.match(few.detail, new RegExp(`at least ${VENDORS_FLOOR}`));
  assert.equal(vendorListVerdict(null).status, 'FAIL');
});

test('suspensionsVerdict: the list read with its date and the PDF\'s date; old or missing WARN', () => {
  const body = {
    date: '2026-12-02', rows: [{}], notices: [{}], pdf: { date: '2026-12-02', read: '2026-12-03T06:00:00Z' },
  };
  assert.deepEqual(suspensionsVerdict(body, NOW), {
    status: 'OK', detail: '1 suspension of 2026-12-02 (1 notice); daily notice PDF of 2026-12-02, read 2026-12-03',
  });
  assert.equal(suspensionsVerdict({
    ...body, notices: [], rows: [], date: null,
  }, NOW).status, 'WARN');
  assert.match(suspensionsVerdict({ ...body, pdf: null }, NOW).detail, /no daily notice PDF read yet/);
  const old = suspensionsVerdict({ ...body, pdf: { date: '2026-11-25', read: '2026-11-25T06:00:00Z' } }, NOW);
  assert.equal(old.status, 'WARN');
  assert.match(old.detail, /read 8 days ago/);
  assert.equal(suspensionsVerdict(undefined, NOW).status, 'FAIL');
});

// order 198: the vendor line says how many vendors are named from the vendor master (plan 187)
test('vendorListVerdict: the names from the vendor master and from the public list', () => {
  assert.deepEqual(vendorListVerdict({
    counts: {
      vendors: 136, named: 136, fromMaster: 136, fromPublic: 0, products: 195, pairs: 2603,
    },
    sources: { files: [{}, {}, {}] },
  }), { status: 'OK', detail: '136 vendors (136 named: 136 from the vendor master, 0 from the public vendor list), 195 products, 2,603 vendor products' });
  assert.match(vendorListVerdict({
    counts: {
      vendors: 129, named: 60, fromMaster: 0, fromPublic: 60, products: 195, pairs: 2603,
    },
    sources: { files: [{}, {}] },
  }).detail, /60 named: 0 from the vendor master, 60 from the public vendor list/);
});
