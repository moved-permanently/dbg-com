import { test } from 'node:test';
import assert from 'node:assert/strict';
import { furtherVariants } from '../tools/importer/lib/further-band.js';

// order 166: www's grey "Weitere Informationen" box before the footer
// (dbg-footer-before-content-section: HV 2021, DB1 Ventures) was dropped with the footer; it is
// kept as the further-information band, as the box of the explainer and insight articles is
// order 168: www sets that box's links side by side with arrows, not as the article box's white
// list (HV 2021: 164 px on www at 1280, ours 381): variant icon-links
test('furtherVariants: band on articles; band icon-links for the box before the footer, else plain', () => {
  assert.deepEqual(furtherVariants({ article: true }), ['band']);
  assert.deepEqual(furtherVariants({ beforeFooter: true }), ['band', 'icon-links']);
  assert.deepEqual(furtherVariants({ article: true, beforeFooter: true }), ['band', 'icon-links']);
  assert.deepEqual(furtherVariants({}), []);
  assert.deepEqual(furtherVariants(undefined), []);
});
