/* order 161: /import-plans rows with a plan number, a connector, a target with its column mapping, and a source (a URL, a URL found through a link on a public page, or "drop"); the xetra-instruments rows unchanged */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRows } from '../tools/workers/dbg-edge/src/plans.js';
import { TARGETS, targetNames, registerTarget } from '../tools/workers/dbg-edge/src/import/plan-targets.js';

const XETRA = { plan: 'Xetra: alle handelbaren Instrumente', feed: 'xetra-instruments', every: '6h', active: 'yes' };
const EUREX = {
  plan: 'Eurex: Produktliste', number: '501', connector: 'csv', target: 'eurex-products',
  columns: 'PRODUCT_ID=symbol; PRODUCT_ISIN=isin; PRODUCT_NAME=name; PRODUCT_TYPE_FLAG=type; CURRENCY=currency; PRODUCT_GROUP=segment',
  source: 'https://www.eurex.com/ex-en/markets/productSearch', link: 'productlist.csv', every: '1d', active: 'yes',
};
const TEST = {
  plan: 'Testdaten 9001', number: '9001', connector: 'csv', target: 'noop', columns: '',
  source: 'https://main--dbg-com--moved-permanently.aem.live/testdata/import-plans-testdaten.csv', every: '15m', active: 'yes',
};
const DROP = {
  plan: 'Vendor list (drop)', number: '250', connector: 'csv', target: 'noop', source: 'drop', active: 'yes',
};

test('planRows: a connector row with its number, connector, target, mapping and source; the Xetra row as before', () => {
  const rows = planRows({ data: [XETRA, EUREX, TEST, DROP] });
  assert.deepEqual(rows[0], {
    plan: XETRA.plan, feed: 'xetra-instruments', every: '6h', everyMs: 21600000, active: true, error: null,
  }, 'unchanged');
  assert.deepEqual(rows[1], {
    plan: 'Eurex: Produktliste',
    number: 501,
    connector: 'csv',
    target: 'eurex-products',
    mapping: [
      { from: 'PRODUCT_ID', to: 'symbol' }, { from: 'PRODUCT_ISIN', to: 'isin' }, { from: 'PRODUCT_NAME', to: 'name' },
      { from: 'PRODUCT_TYPE_FLAG', to: 'type' }, { from: 'CURRENCY', to: 'currency' }, { from: 'PRODUCT_GROUP', to: 'segment' },
    ],
    source: { kind: 'link', url: 'https://www.eurex.com/ex-en/markets/productSearch', link: 'productlist.csv' },
    // order 162: the sheet an Excel plan reads (none here)
    sheet: null,
    feed: 'connector',
    every: '1d',
    everyMs: 86400000,
    active: true,
    error: null,
  });
  assert.deepEqual(rows[2].source, { kind: 'url', url: TEST.source });
  assert.deepEqual([rows[3].source, rows[3].everyMs, rows[3].error], [{ kind: 'drop' }, null, null], 'a drop plan needs no interval');
});

test('planRows: bad connector rows say why; a plan number twice is an error on the second', () => {
  const bad = (over) => planRows({ data: [{ ...TEST, ...over }] })[0].error;
  assert.match(bad({ number: '' }), /plan number/);
  assert.match(bad({ number: '12a' }), /plan number/);
  assert.match(bad({ connector: 'docx' }), /unknown connector "docx" \(known: csv, xls, zip-csv, pdf-as-is, www-announcements, eurex-circulars, eurex-trading-report\)/);
  assert.match(bad({ target: 'pages' }), /unknown target "pages"/);
  assert.match(bad({ source: 'ftp://x/y.csv' }), /source/);
  assert.match(bad({ source: 'http://example.com/x.csv' }), /https/);
  assert.match(bad({ source: '' }), /source/);
  assert.match(bad({ columns: 'PRODUCT_ID' }), /COLUMN=field/);
  assert.match(bad({ every: '' }), /every/);
  assert.match(bad({ link: 'x.csv', source: 'drop' }), /link/);
  assert.equal(bad({ connector: 'xls' }), null, 'a registered name that is not built yet is a valid plan (its runs say so)');
  const twice = planRows({ data: [TEST, { ...TEST, plan: 'Testdaten 9001 again' }] });
  assert.deepEqual(twice.map((r) => r.error), [null, 'plan number 9001 is already used by "Testdaten 9001"']);
});

test('the targets: eurex-products and noop; another can register (order 162)', () => {
  // order 162 registered md-products, md-vendors, suspensions and file-as-is (import/formats.js),
  // order 167 announcement-pages (import/announcement-plan.js), order 203 circular-pages
  assert.deepEqual(targetNames(), ['eurex-products', 'noop', 'md-products', 'md-vendors', 'md-vendor-master', 'suspensions', 'file-as-is', 'announcement-pages', 'circular-pages', 'eurex-trading-volumes']);
  assert.deepEqual(TARGETS['eurex-products'].required, ['symbol', 'isin', 'name', 'type']);
  registerTarget('testdaten-target', { required: [], write: async () => ({ ok: true }) });
  assert.ok(targetNames().includes('testdaten-target'));
  assert.equal(planRows({ data: [{ ...TEST, target: 'testdaten-target' }] })[0].error, null);
  assert.throws(() => registerTarget('noop', { write: async () => ({}) }), /already registered/);
});
