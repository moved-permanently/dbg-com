/* the import monitor's path browser for the editorial override: the six folders of the IR
   announcements feed (the Worker's lists), their pages from the query index with the dates of the
   news route, newest first, and the filter. Invented titles. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDERS, folderCounts, folderPages, filterPages, loadIndex, loadFolder, newsUrl,
} from '../blocks/import-center/path-browser-core.js';
import { ANNOUNCEMENT_LISTS } from '../tools/workers/dbg-edge/src/import/announcements.js';

const [FOLDER] = FOLDERS.filter((f) => f.source === 'dbg-voting-rights' && f.lang === 'en');
const HOST = 'https://deutsche-boerse.goeslive.today';
const INDEX = [
  { path: FOLDER.path, title: 'The list itself' },
  { path: `${FOLDER.path}/testdaten-ag-1`, title: 'Testdaten AG' },
  { path: `${FOLDER.path}/testdaten-ag-2`, title: 'Testdaten AG' },
  { path: `${FOLDER.path}/beta-se-3`, title: 'Beta SE' },
  { path: `${FOLDER.path}/alpha-se-4`, title: 'Alpha SE' },
  { path: `${FOLDER.path}/deeper/page`, title: 'Not a detail page' },
  { path: '/dbg-en/media/news', title: 'Elsewhere' },
];
const NEWS = [
  { date: '2026-11-17', title: 'Testdaten AG', showcaseUrl: `${HOST}${FOLDER.path}/testdaten-ag-1` },
  { date: '2026-12-17', title: 'Testdaten AG', showcaseUrl: `${HOST}${FOLDER.path}/testdaten-ag-2` },
  { date: '2026-12-18', title: 'Not on the showcase yet' },
];
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

test('FOLDERS: exactly the lists the Worker accepts for an override, English first', () => {
  const key = (l) => `${l.lang} ${l.source} ${l.path}`;
  assert.deepEqual(FOLDERS.map(key).sort(), ANNOUNCEMENT_LISTS.map(key).sort());
  assert.deepEqual(FOLDERS.map((f) => f.lang), ['en', 'en', 'en', 'de', 'de', 'de']);
});

test('folderCounts: the detail pages directly in each folder', () => {
  const counts = folderCounts(INDEX);
  assert.equal(counts[FOLDER.path], 4);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 4);
  assert.equal(folderCounts(null)[FOLDER.path], 0);
});

test('folderPages: newest first with the date of the news route, the undated ones after them by title', () => {
  assert.deepEqual(folderPages(FOLDER, INDEX, NEWS).map((p) => [p.title, p.date, p.path.split('/').pop()]), [
    ['Testdaten AG', '17 Dec 2026', 'testdaten-ag-2'],
    ['Testdaten AG', '17 Nov 2026', 'testdaten-ag-1'],
    ['Alpha SE', '', 'alpha-se-4'],
    ['Beta SE', '', 'beta-se-3'],
  ]);
});

test('filterPages: every word, in the title, the date or the path, in any case', () => {
  const pages = folderPages(FOLDER, INDEX, NEWS);
  const ends = (q) => filterPages(pages, q).map((p) => p.path.split('/').pop());
  assert.deepEqual(ends('testdaten nov'), ['testdaten-ag-1']);
  assert.deepEqual(ends('BETA'), ['beta-se-3']);
  assert.deepEqual(ends('ag-2'), ['testdaten-ag-2']);
  assert.equal(filterPages(pages, '  ').length, 4);
  assert.deepEqual(ends('nothing'), []);
});

test('loadIndex and loadFolder: the index once, the news of one folder; without dates when the news route fails', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    return json(url.startsWith('/query-index') ? { data: INDEX } : { items: NEWS });
  };
  const index = await loadIndex(fetchFn);
  assert.equal(index.data.length, INDEX.length);
  assert.equal((await loadFolder(FOLDER, index.data, fetchFn))[0].date, '17 Dec 2026');
  assert.deepEqual(calls, ['/query-index.json?limit=10000', newsUrl(FOLDER)]);
  assert.equal(newsUrl(FOLDER), '/api/news?source=dbg-voting-rights&lang=en&limit=500');
  const down = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual((await loadFolder(FOLDER, INDEX, down)).map((p) => p.date), ['', '', '', '']);
  assert.equal((await loadIndex(down)).error.kind, 'network');
});
