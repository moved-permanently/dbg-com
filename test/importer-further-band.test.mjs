import { test } from 'node:test';
import assert from 'node:assert/strict';
import { furtherVariants } from '../tools/importer/lib/further-band.js';

// order 166: www's grey "Weitere Informationen" box before the footer
// (dbg-footer-before-content-section: HV 2021, DB1 Ventures) was dropped with the footer; it is
// kept as the further-information band, as the box of the explainer and insight articles is
test('furtherVariants: band on articles and for the box before the footer, else plain', () => {
  assert.deepEqual(furtherVariants({ article: true }), ['band']);
  assert.deepEqual(furtherVariants({ beforeFooter: true }), ['band']);
  assert.deepEqual(furtherVariants({ article: true, beforeFooter: true }), ['band']);
  assert.deepEqual(furtherVariants({}), []);
  assert.deepEqual(furtherVariants(undefined), []);
});
