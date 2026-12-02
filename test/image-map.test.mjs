import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBox, parseArea, parseBase } from '../blocks/image-map/geometry.js';

// order 143: www's image map (Our Story, Was wir tun): circles on a 1532 x 1200 picture link to
// the topic pages; the block lays one link over each circle, in percent of the picture's own
// size, so it scales with the picture (www: 591,232,92 at 1532 px is 473,186,74 at 1225 px)
test('parseArea: shape and numbers from "circle 591,232,92"', () => {
  assert.deepEqual(parseArea('circle 591,232,92'), { shape: 'circle', coords: [591, 232, 92] });
  assert.deepEqual(parseArea(' rect 10, 20, 110, 70 '), { shape: 'rect', coords: [10, 20, 110, 70] });
  assert.equal(parseArea('circle 1,2'), null);
  assert.equal(parseArea('poly 1,2,3,4,5,6'), null);
  assert.equal(parseArea(''), null);
  assert.equal(parseArea(undefined), null);
});

test('parseBase: the picture size "1532 x 1200"', () => {
  assert.deepEqual(parseBase('1532 x 1200'), { width: 1532, height: 1200 });
  assert.deepEqual(parseBase('1532x1200'), { width: 1532, height: 1200 });
  assert.equal(parseBase('wide'), null);
  assert.equal(parseBase(''), null);
});

test('areaBox: the circle or rectangle in percent of the picture', () => {
  const base = { width: 1532, height: 1200 };
  const b = areaBox({ shape: 'circle', coords: [591, 232, 92] }, base);
  assert.equal(b.left.toFixed(2), (((591 - 92) / 1532) * 100).toFixed(2));
  assert.equal(b.top.toFixed(2), (((232 - 92) / 1200) * 100).toFixed(2));
  assert.equal(b.width.toFixed(2), ((184 / 1532) * 100).toFixed(2));
  assert.equal(b.height.toFixed(2), ((184 / 1200) * 100).toFixed(2));
  assert.equal(b.round, true);
  const r = areaBox({ shape: 'rect', coords: [10, 20, 110, 70] }, { width: 200, height: 100 });
  assert.deepEqual(r, {
    left: 5, top: 20, width: 50, height: 50, round: false,
  });
  assert.equal(areaBox({ shape: 'circle', coords: [1, 1, 1] }, null), null);
  assert.equal(areaBox(null, base), null);
});
