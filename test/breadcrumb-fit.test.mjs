import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitItems } from '../blocks/breadcrumb/breadcrumb.js';

// the trail fitted from its last item backwards (source pe06 fit): how many leading items are
// hidden and whether the "…" shows. widths: home first; room: the trail width; gap: the list gap
test('fitItems: a trail that fits shows every item and no "…"', () => {
  assert.deepEqual(fitItems([35, 77, 87], 412, 6, 28), { hide: 0, dots: false });
});

// order 163: VSTOXX Derivatives at 412 px filled the trail exactly (141+52+68+60+21 and five
// gaps = 372); room 0 read as "cut", the "…" showed beside all five items, the last one wrapped
// to two lines and the page moved 7 px down and back (CLS 0.13)
test('fitItems: a trail that fills its width exactly is not cut', () => {
  assert.deepEqual(fitItems([21, 60, 68, 52, 141], 372, 6, 28), { hide: 0, dots: false });
});

test('fitItems: a trail too wide hides from the front and shows the "…"', () => {
  // 147 + 58 + 74 + 66 = 345 of 360; Eurex (27) does not fit, and 15 px left is too little for
  // the "…" (34), so Markets goes too
  assert.deepEqual(fitItems([21, 60, 68, 52, 141], 360, 6, 28), { hide: 2, dots: true });
  // 151 + 62 + 78 + 70 = 361 of 391: 30 px left, room for the "…" (30), so only the home item goes
  assert.deepEqual(fitItems([21, 60, 68, 52, 141], 391, 10, 20), { hide: 1, dots: true });
});

test('fitItems: a last item wider than the trail hides the rest, the "…" shows', () => {
  assert.deepEqual(fitItems([21, 400], 300, 6, 28), { hide: 2, dots: true });
  assert.deepEqual(fitItems([], 300, 6, 28), { hide: 0, dots: false });
});
