import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartRows } from '../tools/importer/lib/chart.js';

const DONUT = [[{ label: 'Institutionelle Investoren', labelValue: 90.0 }, { label: 'Privatanl.', labelValue: 10.0 }]];

test('chartRows donut: label | value per slice, as the German pages write it (90,0%)', () => {
  assert.deepEqual(chartRows('donut-chart', DONUT, 'de'), [['Institutionelle Investoren', '90,0%'], ['Privatanl.', '10,0%']]);
});

test('chartRows donut on English pages: whole numbers without decimals; the chart block reads "." as a thousands mark', () => {
  const en = [[{ label: 'Institutional investors', labelValue: 90 }, { label: 'Retail', labelValue: 12.5 }]];
  assert.deepEqual(chartRows('donut-chart', en, 'en'), [['Institutional investors', '90%'], ['Retail', '12,5%']]);
});

test('chartRows stacked: a header row of series, then one row per category', () => {
  const data = [
    [{ xAxis: 'Year', yAxis: '2021', cluster: '' }, { xAxis: 'Dividends', yAxis: '551', cluster: '1' }, { xAxis: 'Share buy-backs', yAxis: '0', cluster: '1' }],
    [{ xAxis: 'Year', yAxis: '2022', cluster: '' }, { xAxis: 'Dividends', yAxis: '588', cluster: '1' }, { xAxis: 'Share buy-backs', yAxis: '0', cluster: '1' }],
  ];
  assert.deepEqual(chartRows('stacked-and-clustered-column-chart', data, 'en'), [
    ['', 'Dividends', 'Share buy-backs'], ['2021', '551', '0'], ['2022', '588', '0'],
  ]);
});

test('chartRows: unknown type or no data -> no rows', () => {
  assert.deepEqual(chartRows('line-chart', DONUT, 'de'), []);
  assert.deepEqual(chartRows('donut-chart', null, 'de'), []);
  assert.deepEqual(chartRows('donut-chart', [], 'de'), []);
});
