import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakAfterAccordion, nextKind } from '../tools/importer/lib/accordion-end.js';

// order 127: on www the text after an accordion group stands outside it (Horizontale Dossiers:
// "Die Rolle des Bankensektors" after the four items); our accordion block adopts the default
// content after it in its section, so the importer starts a new section there
test('nextKind: the first content after the accordion group in its column', () => {
  assert.equal(nextKind([]), 'none');
  assert.equal(nextKind([{ text: '' }, { text: '  ' }]), 'none');
  assert.equal(nextKind([{ text: '' }, { text: 'Die Rolle des Bankensektors' }]), 'text');
  assert.equal(nextKind([{ text: 'Item', accordion: true }, { text: 'more' }]), 'accordion');
  assert.equal(nextKind(undefined), 'none');
});

test('breakAfterAccordion: only when page text follows, not in tab panels or accordion items', () => {
  assert.equal(breakAfterAccordion({ next: 'text' }), true);
  assert.equal(breakAfterAccordion({ next: 'none' }), false);
  assert.equal(breakAfterAccordion({ next: 'accordion' }), false);
  assert.equal(breakAfterAccordion({ next: 'text', panel: true }), false);
  assert.equal(breakAfterAccordion({ next: 'text', accordion: true }), false);
  assert.equal(breakAfterAccordion({}), false);
  assert.equal(breakAfterAccordion(undefined), false);
});
