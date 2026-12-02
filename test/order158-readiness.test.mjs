/* order 158: readiness lines: the ad-hoc list holds at least www's German count (or a floor when www cannot be read); /api/search pages of 20 continue each other in the order of one page of 50 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adHocDepthVerdict, searchPagingVerdict, AD_HOC_FLOOR } from '../tools/smoke/checks.mjs';

test('adHocDepthVerdict: at least www\'s count when www answered, else the floor', () => {
  assert.equal(AD_HOC_FLOOR, 40);
  const ok = adHocDepthVerdict({ items: 43, wwwTotal: 43 });
  assert.equal(ok.status, 'OK');
  assert.match(ok.detail, /43 entries, www shows 43/);
  assert.equal(adHocDepthVerdict({ items: 10, wwwTotal: 43 }).status, 'FAIL');
  assert.equal(adHocDepthVerdict({ items: 44, wwwTotal: 43 }).status, 'OK', 'a new one since www was read');
  const floor = adHocDepthVerdict({ items: 43, wwwTotal: null, wwwStatus: 403 });
  assert.equal(floor.status, 'OK');
  assert.match(floor.detail, /www not read \(HTTP 403\): floor 40/);
  assert.equal(adHocDepthVerdict({ items: 10, wwwTotal: null }).status, 'FAIL');
  assert.equal(adHocDepthVerdict({ items: 43, wwwTotal: 400 }).status, 'WARN', 'www lists more than the 300 the API holds: not whole');
});

const hits = (from, n) => Array.from({ length: n }, (_, i) => ({ path: `/p${from + i}` }));

test('searchPagingVerdict: two pages of 20 are the first 40 of a page of 50, with the same total', () => {
  const fifty = { total: 153, items: hits(0, 50) };
  const ok = searchPagingVerdict(fifty, { total: 153, items: hits(0, 20) }, { total: 153, items: hits(20, 20) });
  assert.equal(ok.status, 'OK');
  assert.match(ok.detail, /153 results/);
  assert.equal(searchPagingVerdict(fifty, { total: 150, items: hits(0, 20) }, { total: 153, items: hits(20, 20) }).status, 'FAIL', 'another total');
  assert.equal(searchPagingVerdict(fifty, { total: 153, items: hits(0, 20) }, { total: 153, items: hits(21, 20) }).status, 'FAIL', 'a gap');
  assert.equal(searchPagingVerdict(fifty, { total: 153, items: hits(0, 50) }, { total: 153, items: [] }).status, 'FAIL', 'not 20 a page');
  assert.equal(searchPagingVerdict(null, null, null).status, 'FAIL');
});
