import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedWidth } from '../blocks/table/wide-width.js';

// order 194: www nests a voting rights notice's tables in one outer table, which shrinks to the
// widest of them: on BlackRock 5634284 at 390 px all 16 run 536 px wide (taller rows), where ours
// kept a fixed 728 px. Below 769 px the notice's tables (variant wide auto) share the narrowest
// width the widest of them can take, never more than the 728 px they had.
test('sharedWidth: the widest of the tables\' narrowest widths', () => {
  assert.equal(sharedWidth([311, 194, 107, 26, 460, 492, 536, 158, 457]), 536);
  assert.equal(sharedWidth([506, 685.4, 349]), 686);
});

test('sharedWidth: never more than 728 px; none measured yet keeps 728 px', () => {
  assert.equal(sharedWidth([900, 400]), 728);
  assert.equal(sharedWidth([]), 728);
  assert.equal(sharedWidth([0, 0]), 728);
  assert.equal(sharedWidth([0, 300]), 300);
});
