import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentLabel } from '../blocks/chart/chart.js';

// the class of a stacked segment's value label from its value and drawn height, or null (no label)

test('segmentLabel: a segment with value 0 gets no label inside the bar (order 56)', () => {
  assert.equal(segmentLabel(0, 0), null);
  assert.equal(segmentLabel(-0, 0), null);
});

test('segmentLabel: other segments keep their label, thin ones marked small as before', () => {
  assert.equal(segmentLabel(500, 120), 'chart-value');
  assert.equal(segmentLabel(16, 16), 'chart-value');
  assert.equal(segmentLabel(3, 15.9), 'chart-value chart-value-small');
  assert.equal(segmentLabel(0.4, 0.2), 'chart-value chart-value-small', 'a small value that is not 0 still counts');
});
