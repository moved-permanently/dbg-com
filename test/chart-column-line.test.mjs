import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnLineModel } from '../blocks/chart/chart.js';

const head = ['Month', 'Traded Contracts (in Millions)', 'Open Interest'];
const rows = [['Feb 26', '0.5536', '40,858'], ['Mar', '1.0965', '40,383'], ['Aug', '0.407', '61,884']];

test('columnLineModel: first series columns, second series the line, values in the page language', () => {
  const m = columnLineModel(head, rows, 'en');
  assert.equal(m.category, 'Month');
  assert.equal(m.columns.name, 'Traded Contracts (in Millions)');
  assert.equal(m.line.name, 'Open Interest');
  assert.deepEqual(m.cats.map((c) => c.label), ['Feb 26', 'Mar', 'Aug']);
  assert.deepEqual(m.cats.map((c) => c.column), [0.5536, 1.0965, 0.407]);
  assert.deepEqual(m.cats.map((c) => c.line), [40858, 40383, 61884]);
});

test('columnLineModel: each axis gets its own round top above its largest value', () => {
  const m = columnLineModel(head, rows, 'en');
  assert.ok(m.columns.top >= 1.0965 && m.columns.top <= 1.5, `left top ${m.columns.top}`);
  assert.ok(m.line.top >= 61884 && m.line.top <= 80000, `right top ${m.line.top}`);
  assert.ok(m.columns.step > 0 && m.line.step > 0);
});

test('columnLineModel: German numbers on German pages; rows without a label are skipped', () => {
  const m = columnLineModel(['Monat', 'Kontrakte', 'Open Interest'], [['Feb', '0,55', '40.858'], ['', '1', '2']], 'de');
  assert.deepEqual(m.cats.map((c) => [c.column, c.line]), [[0.55, 40858]]);
});

test('columnLineModel: nothing to draw without categories', () => {
  assert.equal(columnLineModel(head, [], 'en').cats.length, 0);
});
