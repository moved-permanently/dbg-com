import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listColumns, datedLines } from '../tools/importer/lib/teaser-lists.js';

// order 166: DB1 Ventures sets two teaser titles side by side ("News from our partners",
// "DB1 Ventures media releases") with a www news list under each, as grid items of their own; the
// import kept the titles and lost the lists (89 % / 80 % of www's height). Each list goes into its
// title's card as the dated card lines the teaser-grid already has (date, then the linked entry).
test('listColumns: n title cards followed by n lists, list i under card i; anything else stays apart', () => {
  assert.deepEqual(listColumns(2, 2), [0, 1]);
  assert.deepEqual(listColumns(1, 1), [0]);
  assert.equal(listColumns(2, 1), null);
  assert.equal(listColumns(3, 2), null);
  assert.equal(listColumns(0, 0), null);
  assert.equal(listColumns(undefined, 2), null);
});

test('datedLines: a date line, then the linked entry; items without date or title are left out', () => {
  assert.deepEqual(datedLines([
    { date: 'Okt. 19, 2026', title: 'Testdaten Alpha übernimmt Beta', href: '/x/alpha' },
    { date: ' ', title: 'ohne Datum', href: '/x/b' },
    { date: 'Sep. 02, 2026', title: '', href: '/x/c' },
    { date: 'Juni 24, 2026', title: ' Testdaten Gamma ', href: '/x/gamma' },
  ]), [
    { text: 'Okt. 19, 2026' }, { text: 'Testdaten Alpha übernimmt Beta', href: '/x/alpha' },
    { text: 'Juni 24, 2026' }, { text: 'Testdaten Gamma', href: '/x/gamma' },
  ]);
  assert.deepEqual(datedLines(null), []);
});
