import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitItems } from '../blocks/breadcrumb/breadcrumb.js';

// the trail fitted from its last item backwards (source pe06 fit): how many leading items are
// hidden, whether the "…" shows, and whether the last item (the current page) has to wrap.
// widths: home first, each at its one-line width; room: the trail width; gap: the list gap
test('fitItems: a trail that fits shows every item and no "…"', () => {
  assert.deepEqual(fitItems([35, 77, 87], 412, 6, 28), { hide: 0, dots: false, wrap: false });
});

// order 163: VSTOXX Derivatives at 412 px filled the trail exactly (141+52+68+60+21 and five
// gaps = 372); room 0 read as "cut", the "…" showed beside all five items, the last one wrapped
// to two lines and the page moved 7 px down and back (CLS 0.13)
test('fitItems: a trail that fills its width exactly is not cut', () => {
  assert.deepEqual(fitItems([21, 60, 68, 52, 141], 372, 6, 28), { hide: 0, dots: false, wrap: false });
});

test('fitItems: a trail too wide hides from the front and shows the "…"', () => {
  // 147 + 58 + 74 + 66 = 345 of 360; Eurex (27) does not fit, and 15 px left is too little for
  // the "…" (34), so Markets goes too
  assert.deepEqual(fitItems([21, 60, 68, 52, 141], 360, 6, 28), { hide: 2, dots: true, wrap: false });
  // 151 + 62 + 78 + 70 = 361 of 391: 30 px left, room for the "…" (30), so only the home item goes
  assert.deepEqual(fitItems([21, 60, 68, 52, 141], 391, 10, 20), { hide: 1, dots: true, wrap: false });
});

// order 165: the current page is never hidden. Wider than the trail on its own, it stays beside
// the "…" and wraps (it used to leave only the "…"); the same when it fits alone but not with
// the "…" beside it
test('fitItems: the current page stays and wraps when it does not fit', () => {
  assert.deepEqual(fitItems([21, 400], 300, 6, 28), { hide: 1, dots: true, wrap: true });
  assert.deepEqual(fitItems([21, 290], 300, 6, 28), { hide: 1, dots: true, wrap: true });
  assert.deepEqual(fitItems([400], 300, 6, 28), { hide: 0, dots: false, wrap: true });
  assert.deepEqual(fitItems([], 300, 6, 28), { hide: 0, dots: false, wrap: false });
});
