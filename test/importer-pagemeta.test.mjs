import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageMeta } from '../tools/importer/lib/pagemeta.js';

test('pageMeta: detail pages get Template static, landing pages (stage or card landing) none', () => {
  assert.deepEqual(pageMeta('/dbg-de/ueber-uns/engagement/kultur', { stage: false, landing: false }), { Template: 'static' });
  assert.deepEqual(pageMeta('/dbg-de/ueber-uns/deutsche-boerse-group/lokationen', { stage: true, landing: false }), {});
  assert.deepEqual(pageMeta('/dbg-en/about-us/engagement/culture', { stage: false, landing: true }), {});
});

test('pageMeta: the sidebar contact of the section, its -en fragment on English pages', () => {
  assert.deepEqual(
    pageMeta('/dbg-de/investor-relations/aktie-und-anleihen/aktionaersstruktur', { stage: false, landing: false }),
    { Template: 'static', 'sidebar-contact': '/fragments/sidebar-contact-ir' },
  );
  assert.deepEqual(
    pageMeta('/dbg-en/investor-relations/share-and-bonds/analysts', { stage: true, landing: false }),
    { 'sidebar-contact': '/fragments/sidebar-contact-ir-en' },
  );
  assert.deepEqual(
    pageMeta('/dbg-de/media/mediathek/videos', { stage: false, landing: false }),
    { Template: 'static', 'sidebar-contact': '/fragments/sidebar-contact-media' },
  );
  assert.deepEqual(
    pageMeta('/dbg-en/media/media-library/video', { stage: false, landing: true }),
    { 'sidebar-contact': '/fragments/sidebar-contact-media-en' },
  );
});

test('pageMeta: meta pages are static without the brands strip of the footer', () => {
  assert.deepEqual(pageMeta('/dbg-de/meta/weitere-logins-55326', { stage: false, landing: false }), { Template: 'static', 'footer-brands': 'off' });
  assert.deepEqual(pageMeta('/dbg-en/meta/more-logins-82830', { stage: true, landing: false }), { Template: 'static', 'footer-brands': 'off' });
});
