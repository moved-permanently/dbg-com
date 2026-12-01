import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartBlockName } from '../tools/importer/parsers/eurex-chart.js';

test('chartBlockName: the chart types the importer already drew, as before', () => {
  assert.equal(chartBlockName('column-line-mix', 3), 'Chart (column-line)');
  assert.equal(chartBlockName('stacked-column', 4), 'Chart (stacked)');
  assert.equal(chartBlockName('column-line-mix', 2), 'Table (compact)');
  assert.equal(chartBlockName('', 3), 'Table (compact)');
});

test('chartBlockName: a one-series column chart is a stacked chart of one series (TRF: FTSE 100 TRF)', () => {
  assert.equal(chartBlockName('simple-column', 2), 'Chart (stacked)');
  assert.equal(chartBlockName('simple-column', 3), 'Table (compact)');
});

test('chartBlockName: a donut of labels and values is the donut chart (TRF: Cleared volume YTM)', () => {
  assert.equal(chartBlockName('donut-chart', 2), 'Chart (donut)');
  assert.equal(chartBlockName('donut-chart', 3), 'Table (compact)');
});
