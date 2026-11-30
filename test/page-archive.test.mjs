import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  frankfurtToIso, isoToFrankfurtInput, formatFrankfurt, oldestVersion, pageRows, archivePath,
  currentUrl, blockPath, notFoundText, ARCHIVE_HOST, inputAtOrAfter,
} from '../blocks/page-archive/archive-core.js';

/* answers in the contract shape (docs/api/README.md, "Page archive"), values as seen live */
const LIST = {
  path: '/dbg-de',
  items: [
    { id: 140, title: 'Deutsche Börse Group', validFrom: '2026-12-02T08:10:00.000Z', capturedAt: '2026-12-02T08:11:02.000Z', sha: 'b2', url: 'https://deutsche-boerse.goeslive.today/_archive/140/dbg-de' },
    { id: 99, title: 'Deutsche Börse Group', validFrom: '2026-11-30T16:56:39.000Z', capturedAt: '2026-11-30T19:30:38.562Z', sha: 'ba', url: 'https://deutsche-boerse.goeslive.today/_archive/99/dbg-de' },
  ],
};
const INDEX = {
  total: 6,
  data: [
    { path: '/dbg-de/media', title: 'Media' },
    { path: '/dbg-de', title: 'Deutsche Börse Group' },
    { path: '/migration-status/import-center', title: 'Import center' },
    { path: '/library/blocks/table', title: 'table' },
    { path: '/drafts/test', title: 'Draft' },
    { path: '/dbg-de/ueber-uns', title: 'Über uns' },
    { path: '/dbg-de/media', title: 'Media' },
    { path: '/dbg-de/ohne-titel', title: '' },
    { title: 'no path' },
  ],
};

test('a Frankfurt wall time becomes ISO UTC, in winter and in summer', () => {
  assert.equal(frankfurtToIso('2026-11-30T20:15'), '2026-11-30T19:15:00Z');
  assert.equal(frankfurtToIso('2026-07-01T12:00'), '2026-07-01T10:00:00Z');
  assert.equal(frankfurtToIso('2026-11-30T20:15:30'), '2026-11-30T19:15:30Z');
  assert.equal(frankfurtToIso('2027-01-01T00:30'), '2026-12-31T23:30:00Z');
});

test('the switch days: a missing hour moves forward, a doubled hour takes the later one', () => {
  assert.equal(frankfurtToIso('2026-03-29T02:30'), '2026-03-29T01:30:00Z', '02:30 does not exist; 03:30 CEST');
  assert.equal(frankfurtToIso('2026-03-29T03:00'), '2026-03-29T01:00:00Z');
  assert.equal(frankfurtToIso('2026-10-25T02:30'), '2026-10-25T01:30:00Z', '02:30 CET (the second one)');
  assert.equal(frankfurtToIso('2026-10-25T01:30'), '2026-10-24T23:30:00Z');
});

test('anything that is no date and time gives null', () => {
  assert.equal(frankfurtToIso(''), null);
  assert.equal(frankfurtToIso('gestern'), null);
  assert.equal(frankfurtToIso('2026-13-01T10:00'), null);
  assert.equal(frankfurtToIso('2026-02-30T10:00'), null);
  assert.equal(frankfurtToIso(undefined), null);
});

test('an ISO time as the value of a datetime-local field in Frankfurt time', () => {
  assert.equal(isoToFrankfurtInput('2026-11-30T16:56:39.000Z'), '2026-11-30T17:56');
  assert.equal(isoToFrankfurtInput('2026-07-01T10:00:00Z'), '2026-07-01T12:00');
  assert.equal(isoToFrankfurtInput(new Date('2026-12-31T23:30:00Z')), '2027-01-01T00:30');
  assert.equal(isoToFrankfurtInput('nonsense'), '');
  assert.equal(frankfurtToIso(isoToFrankfurtInput('2026-11-30T16:56:00Z')), '2026-11-30T16:56:00Z', 'round trip');
});

test('Frankfurt time for people, German style', () => {
  assert.equal(formatFrankfurt('2026-11-30T16:56:39.000Z'), '30.11.2026, 17:56 Uhr');
  assert.equal(formatFrankfurt('2026-07-01T10:00:00Z'), '01.07.2026, 12:00 Uhr');
  assert.equal(formatFrankfurt(''), '–');
});

test('the oldest version is the one with the earliest validFrom, whatever the order', () => {
  assert.equal(oldestVersion(LIST.items).id, 99);
  assert.equal(oldestVersion([...LIST.items].reverse()).id, 99);
  assert.equal(oldestVersion([{ id: 1, validFrom: 'x' }, { id: 2, validFrom: '2026-11-30T10:00:00Z' }]).id, 2);
  assert.equal(oldestVersion([]), null);
  assert.equal(oldestVersion(undefined), null);
});

test('index rows: group pages by title, untitled last; status, library and drafts left out', () => {
  assert.deepEqual(pageRows(INDEX), [
    { path: '/dbg-de', title: 'Deutsche Börse Group' },
    { path: '/dbg-de/media', title: 'Media' },
    { path: '/dbg-de/ueber-uns', title: 'Über uns' },
    { path: '/dbg-de/ohne-titel', title: '/dbg-de/ohne-titel' },
  ]);
  assert.deepEqual(pageRows({}), []);
  assert.deepEqual(pageRows(undefined), []);
});

test('API paths for the list and for a point in time', () => {
  assert.equal(archivePath('/dbg-de'), '/api/archive?path=%2Fdbg-de');
  assert.equal(archivePath('/dbg-de/media', '2026-11-30T19:15:00Z'), '/api/archive?path=%2Fdbg-de%2Fmedia&at=2026-11-30T19%3A15%3A00Z');
});

test('the current page on the group host; the path from the block row, /dbg-de by default', () => {
  assert.equal(ARCHIVE_HOST, 'https://deutsche-boerse.goeslive.today');
  assert.equal(currentUrl('/dbg-de/media'), 'https://deutsche-boerse.goeslive.today/dbg-de/media');
  assert.equal(blockPath(''), '/dbg-de');
  assert.equal(blockPath(' /dbg-de/media/ '), '/dbg-de/media');
  assert.equal(blockPath('https://deutsche-boerse.goeslive.today/dbg-de/ueber-uns?x=1'), '/dbg-de/ueber-uns');
  assert.equal(blockPath('dbg-de/media'), '/dbg-de/media');
  assert.equal(blockPath('javascript:alert(1)'), '/dbg-de');
});

test('the sentence for a time before the first copy', () => {
  assert.equal(
    notFoundText(LIST.items[1]),
    'Das Archiv dieser Seite beginnt mit ihrer ersten Kopie, gültig ab 30.11.2026, 17:56 Uhr.',
  );
  assert.equal(notFoundText(null), 'Für diese Seite gibt es noch keine archivierte Fassung.');
});

test('offering the first copy rounds up to the minute, so the field is never before it', () => {
  assert.equal(inputAtOrAfter('2026-11-30T16:56:39.000Z'), '2026-11-30T17:57');
  assert.equal(inputAtOrAfter('2026-11-30T16:56:00.000Z'), '2026-11-30T17:56', 'a full minute stays');
  assert.ok(frankfurtToIso(inputAtOrAfter('2026-11-30T16:56:39.000Z')) >= '2026-11-30T16:56:39Z');
  assert.equal(inputAtOrAfter('x'), '');
});

test('a ?path= in the address preselects the page, else the block row, else /dbg-de', async () => {
  const { initialPath } = await import('../blocks/page-archive/archive-core.js');
  assert.equal(initialPath('?path=%2Fdbg-de%2Fmedia', '/dbg-de'), '/dbg-de/media');
  assert.equal(initialPath('?path=/dbg-de/media/', '/dbg-de'), '/dbg-de/media');
  assert.equal(initialPath('', '/dbg-de/ueber-uns'), '/dbg-de/ueber-uns');
  assert.equal(initialPath('?path=javascript:alert(1)', '/dbg-de/ueber-uns'), '/dbg-de/ueber-uns', 'an unusable value falls back to the row');
  assert.equal(initialPath('?path=//evil.example/x', ''), '/dbg-de');
  assert.equal(initialPath('?other=1', ''), '/dbg-de');
});
