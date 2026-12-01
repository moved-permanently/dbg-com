import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactColumns } from '../tools/importer/parsers/eurex-contact-grid.js';

test('contactColumns: www column classes give the contacts per row (FTSE 3, Hotlines and T7 2)', () => {
  assert.equal(contactColumns('dbx-col-sm-12 dbx-col-md-6 dbx-col-xl-4'), 3);
  assert.equal(contactColumns('dbx-col-sm-12 dbx-col-md-12 dbx-col-xl-6'), 2);
  assert.equal(contactColumns('dbx-col-sm-12 dbx-col-md-6 dbx-col-xl-3'), 4);
});

test('contactColumns: a full-width or unknown column is one contact per row', () => {
  assert.equal(contactColumns('dbx-col-12'), 1);
  assert.equal(contactColumns(''), 1);
  assert.equal(contactColumns(undefined), 1);
});
