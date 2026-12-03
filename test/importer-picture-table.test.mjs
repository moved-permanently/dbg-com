import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pictureTable } from '../tools/importer/lib/picture-table.js';

// order 176: the annual report 2021 pages show their key figures as two www tables of three
// pictures each (Finanzielle / Nicht-finanzielle Leistungsindikatoren: net revenue, EBITDA, ESG
// growth ... as 238 px images). The table builder drops pictures in cells (a company logo beside
// text on the career pages), so both tables vanished and only their headings stayed. A table
// whose cells hold only pictures (or nothing) keeps them; a logo beside text is still dropped.
const pic = { text: '', media: true };
const txt = { text: 'Deutsche Börse', media: false };
const empty = { text: '  ', media: false };

test('pictureTable: a table of picture cells keeps its pictures', () => {
  assert.equal(pictureTable([[pic, pic, pic]]), true);
  assert.equal(pictureTable([[pic, empty], [empty, pic]]), true);
});

test('pictureTable: a picture beside text is no picture table (career logos stay dropped)', () => {
  assert.equal(pictureTable([[pic, txt, txt]]), false);
  assert.equal(pictureTable([[{ text: 'Nettoerlöse', media: true }, pic]]), false);
});

test('pictureTable: a table without pictures, an empty table or no rows is none', () => {
  assert.equal(pictureTable([[txt, txt]]), false);
  assert.equal(pictureTable([[empty, empty]]), false);
  assert.equal(pictureTable([]), false);
  assert.equal(pictureTable(), false);
});
