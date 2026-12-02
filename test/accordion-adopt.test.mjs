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

/* order 119: an h2 after the item's last table, chart or picture starts the page's own content
   again (Hotlines EN "Contact information of our business units", Reports "Unsere Erklärungen"
   were hidden in the last panel); an h2 that a table follows stays (Aktienrückkauf ISIN headings) */
test('panelCut: the whole run when no h2 comes after its last table, chart or picture', async () => {
  const { panelCut } = await import('../blocks/accordion/accordion.js');
  const run = [{ kind: 'text', tags: ['P', 'H2'] }, { kind: 'table' }, { kind: 'text', tags: ['H2'] }, { kind: 'table' }];
  assert.deepEqual(panelCut(run), { wrappers: 4, children: 0 });
  assert.deepEqual(panelCut([{ kind: 'text', tags: ['P', 'H3', 'P'] }]), { wrappers: 1, children: 0 });
  assert.deepEqual(panelCut([]), { wrappers: 0, children: 0 });
});

test('panelCut: stops at the first h2 after the last table, chart or picture', async () => {
  const { panelCut } = await import('../blocks/accordion/accordion.js');
  // Hotlines EN: table, then the footnote and the heading
  assert.deepEqual(panelCut([{ kind: 'table' }, { kind: 'text', tags: ['P', 'H2'] }]), { wrappers: 1, children: 1 });
  // Reports: only text, the heading in the middle
  assert.deepEqual(panelCut([{ kind: 'text', tags: ['P', 'P', 'H2', 'P'] }]), { wrappers: 0, children: 2 });
  // the heading opens a later wrapper
  assert.deepEqual(panelCut([{ kind: 'chart' }, { kind: 'text', tags: ['P'] }, { kind: 'text', tags: ['H2', 'P'] }]), { wrappers: 2, children: 0 });
});
