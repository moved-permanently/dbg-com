import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legalTemplate } from '../tools/importer/lib/pagemeta.js';
import { labelContext, labelLevel } from '../tools/importer/lib/labels.js';

// order 152: www's legal pages (Impressum / Imprint, Datenschutz / Privacy Notice, Urheberrechte /
// IP Rights) title their parts with p.p--heading-1 paragraphs, drawn at h1 size (36/40, 30/34 on
// phones) with a paragraph's 1em margin; ours were h2 at 30/40 with 0.83em. These pages get the
// template legal (a body class next to static), and a p--heading-2 label there (Imprint's "This
// website also contains information …", 30/40 on www) sits one level under them, as h3.
const LEGAL = [
  '/dbg-de/meta/impressum', '/dbg-de/meta/datenschutz', '/dbg-de/meta/urheberrechte',
  '/dbg-en/meta/imprint', '/dbg-en/meta/privacy-notice', '/dbg-en/meta/intellectual-property-rights-and-rights-of-use',
];

test('legalTemplate: the six legal pages, German and English', () => {
  LEGAL.forEach((p) => assert.equal(legalTemplate(p), 'legal', p));
});

test('legalTemplate: other meta pages and other pages are not legal', () => {
  ['/dbg-de/meta/disclaimer', '/dbg-en/meta/disclaimer', '/dbg-de/meta/weitere-logins-55326', '/dbg-en/meta/more-logins-82830',
    '/dbg-de/investor-relations', '/dbg-en/meta', '/dbg-de/meta/impressum/x', ''].forEach((p) => assert.equal(legalTemplate(p), '', p));
  assert.equal(legalTemplate(), '');
});

test('labelContext / labelLevel: a p--heading-2 label on a legal page is an h3', () => {
  assert.equal(labelContext({ legal: true }), 'legal');
  assert.equal(labelLevel('legal'), 3);
});

test('labelContext: accordions and tab panels win over the legal page, plain stays h2', () => {
  assert.equal(labelContext({ legal: true, accordion: true }), 'accordion');
  assert.equal(labelContext({ legal: true, panel: true }), 'panel');
  assert.equal(labelContext({}), 'plain');
  assert.equal(labelLevel('plain'), 2);
});
