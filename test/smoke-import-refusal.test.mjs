import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFUSED_CSV, refusedWhole } from '../tools/smoke/checks.mjs';
import { parseInstruments } from '../tools/workers/dbg-edge/src/import/instruments.js';

// order 60: the readiness check sends a file that can never be stored and expects it refused whole

test('REFUSED_CSV: one row whose ISIN can never be valid, refused by the parser before anything is written', () => {
  assert.throws(() => parseInstruments(REFUSED_CSV), /^.*row 2: .* is no valid ISIN/);
});

test('refusedWhole: 400 bad-feed naming row 2 is a refusal; anything else is not', () => {
  assert.equal(refusedWhole(400, { error: 'bad-feed', message: 'row 2: QZ-CHECK-000 is no valid ISIN (format or check digit)' }), true);
  assert.equal(refusedWhole(200, { ok: true, count: 1 }), false, 'stored');
  assert.equal(refusedWhole(400, { error: 'bad-feed', message: 'the file has no rows' }), false, 'another reason');
  assert.equal(refusedWhole(401, { error: 'unauthorized' }), false);
  assert.equal(refusedWhole(500, null), false);
});
