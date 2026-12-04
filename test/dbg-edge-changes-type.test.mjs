/* order 167b: the publish event feed and the IR announcement plan. The plan publishes about 1,000
   copied notices over its backfill (25 every 15 minutes); in the feed's default view they pushed
   the editorial publishes out of the 200 entries of the last 24 h (104 of 200 on 3 Dec 2026, 05:46).
   Each entry now has a type (page or announcement, from the path); the default view is the pages,
   type=announcement the notices, type=all both. Invented paths. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changesQuery, selectChanges, atomFeed, changeType, MAX_CHANGES,
} from '../tools/workers/dbg-edge/src/changes.js';

const DE = '/dbg-de/investor-relations/mitteilungen-und-services';
const EN = '/dbg-en/investor-relations/announcements-and-services';
const entry = (path, minute, brand = 'dbg') => ({
  brand, action: 'publish', path, url: `https://deutsche-boerse.goeslive.today${path}`, lang: path.slice(5, 7), at: `2026-12-03T05:${String(minute).padStart(2, '0')}:00.000Z`,
});

test('changeType: a detail under one of the three IR lists (DE, EN) is an announcement; the lists themselves and other pages are pages (a Eurex circular copy is a circular since order 203)', () => {
  assert.equal(changeType({ brand: 'dbg', path: `${DE}/stimmrechtsmitteilungen/testdaten-ag-1` }), 'announcement');
  assert.equal(changeType({ brand: 'dbg', path: `${EN}/other-regulatory-announcements/testdaten-ag-2` }), 'announcement');
  assert.equal(changeType({ brand: 'dbg', path: `${DE}/stimmrechtsmitteilungen` }), 'page');
  assert.equal(changeType({ brand: 'dbg', path: '/dbg-de/investor-relations/hauptversammlung' }), 'page');
  assert.equal(changeType({ brand: 'eurex', path: '/ex-en/find/circulars/circular-1' }), 'circular');
  assert.equal(changeType({ brand: 'eurex', path: '/ex-en/find/news-center' }), 'page');
});

test('changesQuery: type page by default, announcement, circular (order 203) or all; another value is 400', () => {
  const q = (s) => changesQuery(new URL(`https://x/api/changes${s}`), Date.parse('2026-12-03T06:00:00Z'));
  assert.equal(q('').type, 'page');
  assert.equal(q('?type=announcement').type, 'announcement');
  assert.equal(q('?type=all').type, 'all');
  assert.equal(q('?type=circular').type, 'circular');
  assert.throws(() => q('?type=notice'), (e) => e.status === 400 && /type must be page, announcement, circular or all/.test(e.message));
});

test('selectChanges: the default view keeps the 200 newest pages however many announcements were published; each item says its type', () => {
  const pages = Array.from({ length: 30 }, (_, i) => entry(`/dbg-de/testdaten-seite-${i}`, i));
  const notices = Array.from({ length: 400 }, (_, i) => entry(`${DE}/ad-hoc-meldungen/testdaten-${i}`, 30 + (i % 29)));
  const all = [...pages, ...notices];
  const base = { since: '2026-12-03T00:00:00Z', brands: ['dbg', 'eurex'], lang: null };
  const def = selectChanges(all, { ...base, type: 'page' }, { withTotal: true });
  assert.deepEqual([def.items.length, def.total], [30, 30], 'every page, none pushed out');
  assert.ok(def.items.every((e) => e.type === 'page'));
  const ann = selectChanges(all, { ...base, type: 'announcement' }, { withTotal: true });
  assert.deepEqual([ann.items.length, ann.total], [MAX_CHANGES, 400]);
  assert.ok(ann.items.every((e) => e.type === 'announcement'));
  const both = selectChanges(all, { ...base, type: 'all' }, { withTotal: true });
  assert.equal(both.total, 430);
  // without type (an older caller): all, as before
  assert.equal(selectChanges(all, base, { withTotal: true }).total, 430);
});

test('atomFeed: each entry names its type as a category', () => {
  const [e] = selectChanges([entry(`${EN}/ad-hoc-announcements/testdaten-1`, 1)], {
    since: '2026-12-03T00:00:00Z', brands: ['dbg'], lang: null, type: 'all',
  });
  assert.match(atomFeed([e], { self: 'https://x/api/changes.atom?type=all', updated: e.at }), /<category term="announcement" label="type"\/>/);
});
