import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartRows } from '../tools/importer/parsers/eurex-chart.js';

test('chartRows: one list with all rows (column-line charts) is read as it is', () => {
  const data = [[{ year: 'Feb 26', a: 0.5536, b: 40858 }, { year: 'Mar ', a: 1.0965, b: 40383 }]];
  assert.deepEqual(chartRows(data), { keys: ['year', 'a', 'b'], rows: [{ year: 'Feb 26', a: 0.5536, b: 40858 }, { year: 'Mar', a: 1.0965, b: 40383 }] });
});

test('chartRows: one list per month (stacked charts) is read in full; rows without a category are left out, as on the source', () => {
  const data = [[{ month: 'May 26', x: '80796', y: '76480' }], [{ month: 'Jun', x: '217361', y: '344293' }], [{ x: '109473', y: '137162' }], [{ month: 'Aug', x: '76238', y: '79845' }]];
  const r = chartRows(data);
  assert.deepEqual(r.keys, ['month', 'x', 'y']);
  assert.deepEqual(r.rows.map((x) => x.month), ['May 26', 'Jun', 'Aug']);
  assert.deepEqual(r.rows[1], { month: 'Jun', x: 217361, y: 344293 });
});

test('chartRows: nothing usable gives no rows', () => {
  assert.deepEqual(chartRows(null).rows, []);
  assert.deepEqual(chartRows([]).rows, []);
  assert.deepEqual(chartRows([[]]).rows, []);
});
