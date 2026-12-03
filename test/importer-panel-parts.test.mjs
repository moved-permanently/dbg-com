import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelParts } from '../tools/importer/lib/tabs.js';

// order 140: what a www page-tab panel holds besides its text; a picture slider (m01-stage) in the
// panel is a stage block (inline), as on the page (Strategische Veranstaltungsformate: the three
// X-Lounge pictures, 1225 x 536 on www, were missing on all eight pages, DE and EN)
test('panelParts: the modules a page-tab panel takes, the picture slider among them', () => {
  const parts = panelParts();
  assert.ok(parts.includes('[data-module="m01-stage"]'));
  ['.dbg-headline-container', '.eurex-document-teaser-container', '.contact-big-teaser'].forEach((s) => assert.ok(parts.includes(s), s));
  assert.equal(new Set(parts).size, parts.length);
});

// order 168: an accordion in a page-tab panel (FWB Marktaufsicht / Supervisory bodies: "HÜSt
// überwacht den Handel" and two more items, in the panel's dbg-main-after-section) was not taken:
// the pages ended at 62-68 % of www's height
test('panelParts: an accordion of the panel is among the modules', () => {
  assert.ok(panelParts().includes('.accordion-navigation-container'));
});
