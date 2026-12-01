import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listFor } from '../tools/importer/lib/lists.js';

test('listFor: the media release lists (media and IR, both languages) become the news-feed block', () => {
  const feed = { block: 'news-feed', rows: [['source', 'dbg-press'], ['limit', '10']] };
  ['/dbg-de/media/news-stories/media-releases', '/dbg-en/media/news-stories/press-releases',
    '/dbg-de/investor-relations/mitteilungen-und-services/media-releases',
    '/dbg-en/investor-relations/announcements-and-services/press-releases']
    .forEach((p) => assert.deepEqual(listFor(p), feed, p));
});

test('listFor: the four IR lists wait for their live sources (intro only, no frozen entries)', () => {
  ['/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen',
    '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen',
    '/dbg-de/investor-relations/mitteilungen-und-services/eigengeschaefte-von-fuehrungskraeften',
    '/dbg-de/investor-relations/mitteilungen-und-services/sonstige-regulatorische-meldungen',
    '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements',
    '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings',
    '/dbg-en/investor-relations/announcements-and-services/managers-transactions',
    '/dbg-en/investor-relations/announcements-and-services/other-regulatory-announcements']
    .forEach((p) => assert.deepEqual(listFor(p), { block: null, pending: true }, p));
});

test('listFor: any other search list keeps its entries as static content', () => {
  assert.deepEqual(listFor('/dbg-de/media/mediathek/videos'), { block: 'static' });
  assert.deepEqual(listFor('/dbg-en/media/news-stories/press-releases/some-release-123'), { block: 'static' });
});
