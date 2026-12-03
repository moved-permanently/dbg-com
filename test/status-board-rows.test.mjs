/* order 175: the status board's first paint keeps the height of its table (Lighthouse on
   /dbg-en/demo/status: CLS 0.411, the table moved and grew when /api/status answered). The block
   reserves one row per check of the Worker's probe list; this keeps the two in step. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATUS_ROWS } from '../blocks/status-board/status-core.js';
import { CHECKS } from '../tools/workers/dbg-edge/src/status.js';

test('STATUS_ROWS: one reserved row per check the Worker probes', () => {
  assert.equal(STATUS_ROWS, CHECKS.length);
  assert.equal(STATUS_ROWS, 14);
});
