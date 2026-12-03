import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faultyFileVerdict } from '../tools/smoke/checks.mjs';

// order 166b: the readiness line of the faulty showcase file (plan 394): offered as a download in
// DBG's naming, and refused by the connector for its bad row (the check runs the connector on the
// downloaded file; nothing is dropped on the live site)
const NAME = '091500_394_Web_Sus_Announcement_261202_2.xls';
const WHY = 'row 4: XT000TEST058 is no valid ISIN (format or check digit)';

test('faultyFileVerdict: offered and refused for its row: OK with the name and the reason', () => {
  assert.deepEqual(faultyFileVerdict({ status: 200, name: NAME, error: `${NAME}: ${WHY}` }), {
    status: 'OK', detail: `offered as ${NAME}; refused by the connector: ${WHY}`,
  });
  assert.equal(faultyFileVerdict({ status: 200, name: NAME, error: WHY }).status, 'OK');
});

test('faultyFileVerdict: not offered, off DBG\'s naming, accepted or refused for another reason FAIL', () => {
  assert.match(faultyFileVerdict({ status: 404, name: null, error: null }).detail, /not offered \(HTTP 404\)/);
  assert.match(faultyFileVerdict({ status: 200, name: 'faulty.xls', error: WHY }).detail, /DBG's naming/);
  assert.match(faultyFileVerdict({ status: 200, name: NAME, error: null }).detail, /accepted/);
  assert.match(faultyFileVerdict({ status: 200, name: NAME, error: 'no sheet "Meta data"' }).detail, /not for a bad ISIN/);
  assert.equal(faultyFileVerdict(undefined).status, 'FAIL');
});
