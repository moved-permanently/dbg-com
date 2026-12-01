import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adoptableClasses } from '../blocks/accordion/accordion.js';

test('adoptableClasses: group pages adopt default content, tables, lightbox images and charts', () => {
  // charts since order 101: on www the Statistiken and Inklusion charts sit in closed items
  assert.deepEqual(adoptableClasses(false), ['default-content-wrapper', 'table-wrapper', 'lightbox-image-wrapper', 'chart-wrapper']);
});

test('adoptableClasses: Eurex pages adopt only tables and lightbox images', () => {
  // the Eurex importer writes each panel's text into the block; text after an item is the page's
  // own (the Supervisory Board heading on Management Boards, the FAQ groups on F7 FAQ)
  assert.deepEqual(adoptableClasses(true), ['table-wrapper', 'lightbox-image-wrapper']);
});
