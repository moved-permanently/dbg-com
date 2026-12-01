import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UPSTREAM } from '../tools/workers/dbg-edge/src/api/http.js';
import { API_TIMEOUT_MS } from '../scripts/api.js';

// order 65: on a hanging upstream the Worker's two attempts must end before the browser gives
// up, so the page gets the last good answer instead of the note
test('the Worker gives up on a hanging upstream (two attempts) at least a second before the browser does', () => {
  assert.equal(API_TIMEOUT_MS, 12000);
  assert.ok(2 * UPSTREAM.timeoutMs + 1000 <= API_TIMEOUT_MS, `2 x ${UPSTREAM.timeoutMs} ms + 1 s > ${API_TIMEOUT_MS} ms`);
});
