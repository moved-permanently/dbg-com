/* order 167: the IR announcement details the import plan copies (about 1,000, a page each) are
   their own kind in the search (announcement: "Mitteilung" / "Announcement"), derived from the
   path as the query index's types are, and ranked below editorial pages by relevance: a
   Dividende page stays first however many notices say Dividende. Invented entries. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TYPES, prepare, search, announcementPath,
} from '../blocks/site-search/search.js';

const DE = '/dbg-de/investor-relations/mitteilungen-und-services';
const EN = '/dbg-en/investor-relations/announcements-and-services';

test('announcementPath and prepare: a detail under one of the three IR lists (DE, EN) is an announcement; the list pages and other pages are not', () => {
  assert.ok(TYPES.includes('announcement'));
  assert.equal(announcementPath(`${DE}/stimmrechtsmitteilungen/testdaten-inc-5634286`), true);
  assert.equal(announcementPath(`${DE}/ad-hoc-meldungen/testdaten-ag-5552672`), true);
  assert.equal(announcementPath(`${DE}/sonstige-regulatorische-meldungen/testdaten-1`), true);
  assert.equal(announcementPath(`${EN}/notifications-of-major-holdings/testdaten-1`), true);
  assert.equal(announcementPath(`${EN}/ad-hoc-announcements/testdaten-1`), true);
  assert.equal(announcementPath(`${EN}/other-regulatory-announcements/testdaten-1`), true);
  assert.equal(announcementPath(`${DE}/stimmrechtsmitteilungen`), false, 'the list');
  assert.equal(announcementPath('/dbg-de/investor-relations/hauptversammlung'), false);
  const [entry] = prepare([{ path: `${DE}/ad-hoc-meldungen/testdaten-ag-1`, title: 'Testdaten', type: 'page' }]);
  assert.equal(entry.type, 'announcement', 'the index says page (its path rule knows no announcement)');
});

test('search: by relevance an announcement comes after every editorial page that matches, by date as before; the type filters and counts', () => {
  const entries = prepare([
    { path: '/dbg-de/investor-relations/aktie/dividende', title: 'Aktie', description: 'Dividende und Ausschüttung', lastModified: 100 },
    { path: `${DE}/ad-hoc-meldungen/dividende-testdaten-1`, title: 'Testdaten AG: Dividende', description: 'Dividende', lastModified: 300 },
    { path: `${DE}/ad-hoc-meldungen/dividende-testdaten-2`, title: 'Testdaten AG: Dividende erhöht', description: 'Dividende', lastModified: 200 },
    { path: '/dbg-de/media/news/dividende-testdaten-3', title: 'Dividende', type: 'news', lastModified: 50 },
  ]);
  const r = search(entries, { q: 'Dividende', lang: 'de' });
  assert.deepEqual(r.items.map((x) => x.entry.type), ['news', 'page', 'announcement', 'announcement']);
  assert.equal(r.facets.type.announcement, 2);
  const only = search(entries, { q: 'Dividende', lang: 'de', types: ['announcement'] });
  assert.equal(only.total, 2);
  const byDate = search(entries, { q: 'Dividende', lang: 'de', sort: 'date' });
  assert.equal(byDate.items[0].entry.item.path, `${DE}/ad-hoc-meldungen/dividende-testdaten-1`);
});

test('search: an editorial page in the other language (no twin) still comes before every announcement in the page language', async () => {
  const { languageView } = await import('../blocks/site-search/search.js');
  const entries = languageView(prepare([
    { path: '/dbg-de/demo/graphql', title: 'Hauptversammlung im Test', lang: 'de', lastModified: 100 },
    { path: `${EN}/notifications-of-major-holdings/testdaten-hauptversammlung-1`, title: 'Testdaten Hauptversammlung', lang: 'en', lastModified: 300 },
    { path: '/dbg-en/investor-relations/annual-general-meeting-2020', title: 'Annual General Meeting', description: 'Hauptversammlung', lang: 'en', lastModified: 50 },
  ]), 'en');
  const r = search(entries, { q: 'Hauptversammlung', lang: 'en' });
  assert.deepEqual(r.items.map((x) => x.entry.item.path), [
    '/dbg-en/investor-relations/annual-general-meeting-2020',
    '/dbg-de/demo/graphql',
    `${EN}/notifications-of-major-holdings/testdaten-hauptversammlung-1`,
  ]);
});
