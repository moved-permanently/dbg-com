import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headerRoles } from '../scripts/eurex-tables.js';

// order 163: a green head row with one title cell and two empty ones (STOXX sectors) gave empty
// column headers (axe empty-table-header); an empty cell in a header row stays a cell
test('headerRoles: the filled cells of a header row are column headers, empty ones stay cells', () => {
  assert.deepEqual(headerRoles(['STOXX Sector Derivatives', '', ' ']), ['columnheader', 'cell', 'cell']);
  assert.deepEqual(headerRoles(['', 'Futures', 'Options']), ['cell', 'columnheader', 'columnheader']);
});

test('headerRoles: a header row with every cell filled is all column headers', () => {
  assert.deepEqual(headerRoles(['Product', 'Last price', 'Time']), ['columnheader', 'columnheader', 'columnheader']);
  assert.deepEqual(headerRoles([]), []);
});
