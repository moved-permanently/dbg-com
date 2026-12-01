import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsEntries, IR_LISTS } from '../tools/smoke/checks.mjs';

// order 68: the readiness check reads the live IR lists (no writes)

test('newsEntries: the entries of a /api/news answer that belong to the source and have title, link and date', () => {
  const body = {
    items: [
      { source: 'dbg-ad-hoc', date: '2026-11-27', title: 'Ad-hoc', url: 'https://www.deutsche-boerse.com/dbg-de/x' },
      { source: 'dbg-ad-hoc', date: '2026-09-09', title: '', url: 'https://www.deutsche-boerse.com/dbg-de/y' },
      { source: 'dbg-press', date: '2026-11-30', title: 'Press', url: 'https://www.deutsche-boerse.com/dbg-de/z' },
      { source: 'dbg-ad-hoc', date: null, title: 'No date', url: 'https://www.deutsche-boerse.com/dbg-de/w' },
      { source: 'dbg-ad-hoc', date: '2026-04-01', title: 'Bad link', url: 'javascript:alert(1)' },
    ],
  };
  assert.equal(newsEntries(body, 'dbg-ad-hoc'), 1);
  assert.equal(newsEntries({ items: [] }, 'dbg-ad-hoc'), 0);
  assert.equal(newsEntries(null, 'dbg-ad-hoc'), 0);
});

test('IR_LISTS: the three IR sources with their German and English list pages on the showcase', () => {
  assert.deepEqual(IR_LISTS, [
    ['dbg-ad-hoc', '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen', '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements'],
    ['dbg-voting-rights', '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen', '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings'],
    ['dbg-regulatory', '/dbg-de/investor-relations/mitteilungen-und-services/sonstige-regulatorische-meldungen', '/dbg-en/investor-relations/announcements-and-services/other-regulatory-announcements'],
  ]);
});
