/* order 129: a readiness line for the Eurex product sheet (ema-adobe's order 126) and FBEU */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eurexProductsProblems } from '../tools/smoke/checks.mjs';

const row = (code, id) => ({
  code, id, name: `${code} Futures`, underlying: 'X', currency: 'EUR', decimals: '2', fragment: `/ex-en/markets/x/${id}`, page: `/ex-en/markets/x/${code}-1`,
});
const sheet = (rows) => ({ total: rows.length, data: rows });
const fbeu = { product: 'FBEU', expiries: [{ expiry: '2026-12', last: 130.1 }] };

test('eurexProductsProblems: the sheet gives at least 4 valid products (the Worker\'s own check), FBEU answers with rows', () => {
  const four = sheet([row('FDAX', '34642'), row('FESX', '34652'), row('FGBL', '34816'), row('FBEU', '4663')]);
  assert.deepEqual(eurexProductsProblems(four, fbeu), { problems: [], products: ['FDAX', 'FESX', 'FGBL', 'FBEU'] });
  const bad = sheet([row('FDAX', '34642'), row('FESX', '34652'), row('FGBL', 'x'), { ...row('FBEU', '4663'), page: 'https://evil.example/x' }]);
  assert.deepEqual(eurexProductsProblems(bad, fbeu).problems, ['2 valid products in the sheet, want at least 4']);
  assert.deepEqual(eurexProductsProblems(null, fbeu).problems, ['the sheet did not answer as JSON']);
  assert.deepEqual(eurexProductsProblems(four, { product: 'FBEU', expiries: [] }).problems, ['FBEU answered without rows']);
  assert.deepEqual(eurexProductsProblems(four, null).problems, ['FBEU did not answer as JSON']);
});
