/**
 * import-center path browser core, no DOM: the pages an editor can take out of the feed. The six
 * folders of the IR announcements (the lists of import plan 9600, as in the Worker's
 * import/announcements.js), their pages from the query index, and their dates from the news route.
 * Unit tests: test/import-center-path-browser.test.mjs.
 */
import { HOST, callJson } from './import-core.js';

const EN = '/dbg-en/investor-relations/announcements-and-services';
const DE = '/dbg-de/investor-relations/mitteilungen-und-services';
export const FOLDERS = [
  ['dbg-ad-hoc', 'en', `${EN}/ad-hoc-announcements`, 'Ad-hoc announcements'],
  ['dbg-voting-rights', 'en', `${EN}/notifications-of-major-holdings`, 'Notifications of major holdings'],
  ['dbg-regulatory', 'en', `${EN}/other-regulatory-announcements`, 'Other regulatory announcements'],
  ['dbg-ad-hoc', 'de', `${DE}/ad-hoc-meldungen`, 'Ad-hoc-Meldungen (German)'],
  ['dbg-voting-rights', 'de', `${DE}/stimmrechtsmitteilungen`, 'Stimmrechtsmitteilungen (German)'],
  ['dbg-regulatory', 'de', `${DE}/sonstige-regulatorische-meldungen`, 'Sonstige regulatorische Meldungen (German)'],
].map(([source, lang, path, title]) => ({
  source, lang, path, title,
}));
/** pages shown at first, and with every "Show more" */
export const PAGE_SIZE = 10;

const INDEX_URL = '/query-index.json?limit=10000';
const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const defaultFetch = (...args) => window.fetch(...args);

/** the index rows directly in a folder */
const rowsIn = (folder, index) => (index || []).filter((row) => {
  const path = String(row.path || '');
  return path.startsWith(`${folder.path}/`) && !path.slice(folder.path.length + 1).includes('/');
});

/** { folder path: number of pages } */
export function folderCounts(index) {
  return Object.fromEntries(FOLDERS.map((f) => [f.path, rowsIn(f, index).length]));
}

/** a folder's pages [{ path, title, date }], newest first, those without a known date last */
export function folderPages(folder, index, news = []) {
  const dates = new Map((news || [])
    .filter((i) => String(i.showcaseUrl || '').startsWith(`https://${HOST}/`))
    .map((i) => [new URL(i.showcaseUrl).pathname, String(i.date || '')]));
  return rowsIn(folder, index)
    .map((row) => ({ path: row.path, title: String(row.title || row.path), iso: dates.get(row.path) || '' }))
    .sort((a, b) => b.iso.localeCompare(a.iso) || a.title.localeCompare(b.title))
    .map(({ iso, ...page }) => ({ ...page, date: iso ? day.format(new Date(iso)) : '' }));
}

/** the pages with every word of the query in their title, date or path */
export function filterPages(pages, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return pages.filter((p) => {
    const text = `${p.title} ${p.date} ${p.path}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export const newsUrl = (folder) => `/api/news?${new URLSearchParams({ source: folder.source, lang: folder.lang, limit: '500' })}`;

/** the query index: { data } or { error } */
export async function loadIndex(fetchFn = defaultFetch) {
  const r = await callJson(INDEX_URL, { headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { data: r.body.data || [] } : { error: r.error };
}

/** a folder's pages, without dates when the news route does not answer */
export async function loadFolder(folder, index, fetchFn = defaultFetch) {
  const r = await callJson(newsUrl(folder), { headers: { accept: 'application/json' } }, fetchFn);
  return folderPages(folder, index, r.ok ? r.body.items : []);
}
