import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listFor } from '../tools/importer/lib/lists.js';

// a list page shows its entries as www's result cards (variant results, order 78)
const feed = (source) => ({ block: 'news-feed', variants: ['results'], rows: [['source', source], ['limit', '10']] });

test('listFor: the media release lists (media and IR, both languages) become the news-feed block', () => {
  ['/dbg-de/media/news-stories/media-releases', '/dbg-en/media/news-stories/press-releases',
    '/dbg-de/investor-relations/mitteilungen-und-services/media-releases',
    '/dbg-en/investor-relations/announcements-and-services/press-releases']
    .forEach((p) => assert.deepEqual(listFor(p), feed('dbg-press'), p));
});

test('listFor: the three IR announcement lists read their live sources (order 63), same rows in both languages', () => {
  [['/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen', 'dbg-ad-hoc'],
    ['/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements', 'dbg-ad-hoc'],
    ['/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen', 'dbg-voting-rights'],
    ['/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings', 'dbg-voting-rights'],
    ['/dbg-de/investor-relations/mitteilungen-und-services/sonstige-regulatorische-meldungen', 'dbg-regulatory'],
    ['/dbg-en/investor-relations/announcements-and-services/other-regulatory-announcements', 'dbg-regulatory']]
    .forEach(([p, source]) => assert.deepEqual(listFor(p), feed(source), p));
});

test("listFor: managers' transactions is a static page with its year-by-year tables (no live source)", () => {
  ['/dbg-de/investor-relations/mitteilungen-und-services/eigengeschaefte-von-fuehrungskraeften',
    '/dbg-en/investor-relations/announcements-and-services/managers-transactions']
    .forEach((p) => assert.deepEqual(listFor(p), { block: 'static' }, p));
});

test('listFor: any other search list keeps its entries as static content', () => {
  assert.deepEqual(listFor('/dbg-de/media/mediathek/videos'), { block: 'static' });
  assert.deepEqual(listFor('/dbg-en/media/news-stories/press-releases/some-release-123'), { block: 'static' });
});
