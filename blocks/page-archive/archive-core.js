/**
 * page-archive core, no DOM: Frankfurt wall time <-> ISO UTC, German formatting, the oldest
 * version, the page list from the query index and the /api/archive paths
 * (docs/api/README.md, "Page archive"). Unit tests: test/page-archive.test.mjs.
 */

export const ARCHIVE_HOST = 'https://deutsche-boerse.goeslive.today';
export const DEFAULT_PATH = '/dbg-de';
const ZONE = 'Europe/Berlin';
const LEFT_OUT = [/^\/migration-status(\/|$)/, /^\/library\//, /^\/drafts\//];

const wall = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** the Frankfurt wall clock of an instant as { y, mo, d, h, mi, s } */
function wallParts(ms) {
  const p = Object.fromEntries(wall.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return {
    y: Number(p.year),
    mo: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour),
    mi: Number(p.minute),
    s: Number(p.second),
  };
}

/** how far Frankfurt is ahead of UTC at an instant, in ms */
function offsetAt(ms) {
  const w = wallParts(ms);
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

const isoSeconds = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * "2026-11-30T20:15" (a datetime-local value, Frankfurt time) as "2026-11-30T19:15:00Z"; a time
 * that does not exist (spring switch) moves forward, a doubled one (autumn) is the later; else null
 */
export function frankfurtToIso(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value || '').trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x || 0));
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const check = new Date(guess);
  const sameDay = check.getUTCMonth() === mo - 1 && check.getUTCDate() === d;
  if (!sameDay || h > 23 || mi > 59 || s > 59) return null;
  const first = guess - offsetAt(guess);
  const second = guess - offsetAt(first);
  return isoSeconds(offsetAt(first) === offsetAt(second) ? second : Math.max(first, second));
}

/** an ISO time (or Date) as a datetime-local value in Frankfurt time, "2026-11-30T17:56" */
export function isoToFrankfurtInput(value) {
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return '';
  const w = wallParts(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${w.y}-${two(w.mo)}-${two(w.d)}T${two(w.h)}:${two(w.mi)}`;
}

/** a datetime-local value at or after an ISO time (rounded up to the minute), so it finds it */
export function inputAtOrAfter(value) {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? '' : isoToFrankfurtInput(Math.ceil(ms / 60000) * 60000);
}

const people = new Intl.DateTimeFormat('de-DE', {
  timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** "30.11.2026, 17:56 Uhr" */
export function formatFrankfurt(value) {
  const ms = new Date(value || NaN).getTime();
  return Number.isNaN(ms) ? '–' : `${people.format(ms)} Uhr`;
}

/** the version with the earliest valid validFrom, or null */
export function oldestVersion(items) {
  return (Array.isArray(items) ? items : [])
    .filter((v) => v && !Number.isNaN(new Date(v.validFrom).getTime()))
    .reduce((old, v) => (!old || new Date(v.validFrom) < new Date(old.validFrom) ? v : old), null);
}

/** the group pages of a query index answer: { path, title } without status, library and drafts;
 * by title, pages without a title last (titled with their path) */
export function pageRows(index) {
  const seen = new Set();
  return (Array.isArray(index?.data) ? index.data : [])
    .filter((r) => typeof r?.path === 'string' && r.path.startsWith('/'))
    .filter((r) => !LEFT_OUT.some((re) => re.test(r.path)))
    .filter((r) => (seen.has(r.path) ? false : seen.add(r.path)))
    .map((r) => ({ path: r.path, title: String(r.title || '').trim() }))
    // titled pages by title, untitled ones last by path (shown with their path)
    .sort((a, b) => (!a.title - !b.title)
      || a.title.localeCompare(b.title, 'de', { sensitivity: 'base' }) || a.path.localeCompare(b.path))
    .map((r) => ({ path: r.path, title: r.title || r.path }));
}

/** /api/archive for the version list of a path, or for the version valid at an ISO time */
export function archivePath(path, at) {
  const params = new URLSearchParams({ path });
  if (at) params.set('at', at);
  return `/api/archive?${params}`;
}

/** the current published page */
export const currentUrl = (path) => `${ARCHIVE_HOST}${path}`;

/** the page path of an authored row: a path or a group URL; /dbg-de when empty or unusable */
export function blockPath(value) {
  let v = String(value || '').trim();
  if (/^https?:\/\//i.test(v)) {
    try {
      v = new URL(v).pathname;
    } catch {
      return DEFAULT_PATH;
    }
  }
  if (!v || /^[a-z][a-z0-9+.-]*:/i.test(v)) return DEFAULT_PATH;
  v = `/${v.replace(/^\/+/, '')}`.replace(/[?#].*$/, '').replace(/\/+$/, '');
  return /^\/[\w\-/.%]+$/.test(v) ? v : DEFAULT_PATH;
}

/** the page to start with: a usable ?path= from the address, else the block row, else /dbg-de */
export function initialPath(search, rowValue) {
  const fromAddress = String(new URLSearchParams(search || '').get('path') || '').trim();
  const usable = fromAddress.startsWith('/') && !fromAddress.startsWith('//')
    && /^\/[\w\-/.%]+$/.test(fromAddress);
  return blockPath(usable ? fromAddress : rowValue);
}

/** the sentence for a time before the first copy of the page */
export function notFoundText(oldest) {
  if (!oldest) return 'Für diese Seite gibt es noch keine archivierte Fassung.';
  return `Das Archiv dieser Seite beginnt mit ihrer ersten Kopie, gültig ab ${formatFrankfurt(oldest.validFrom)}.`;
}
