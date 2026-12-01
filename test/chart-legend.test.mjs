import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legendRows } from '../blocks/chart/chart.js';

// widths: each legend entry (swatch, gap and text), gap: the space between entries on one row

test('legendRows: entries that fit stay on one row', () => {
  assert.deepEqual(legendRows([215, 116], 1000, 30), [{ items: [0, 1], width: 361 }]);
});

test('legendRows: an entry that would run past the available width starts a new row (390 px phone)', () => {
  // "Dividenden (für das Vorjahr)" and "Aktienrückkäufe" measured at 390 px; the chart is 328 px wide
  assert.deepEqual(legendRows([215, 116], 312, 30), [{ items: [0], width: 215 }, { items: [1], width: 116 }]);
});

test('legendRows: rows fill up greedily in the authored order', () => {
  assert.deepEqual(legendRows([100, 100, 100, 100], 340, 20), [
    { items: [0, 1, 2], width: 340 },
    { items: [3], width: 100 },
  ]);
});

test('legendRows: an entry wider than the space gets a row of its own; no entries, no rows', () => {
  assert.deepEqual(legendRows([50, 400, 50], 300, 30), [
    { items: [0], width: 50 }, { items: [1], width: 400 }, { items: [2], width: 50 },
  ]);
  assert.deepEqual(legendRows([], 300, 30), []);
});
