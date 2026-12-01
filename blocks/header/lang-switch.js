/**
 * The DE/EN switch of the group site: each language link goes to the page's counterpart from the
 * language map (the DA sheet /language-map, columns de and en), else to the other language's
 * homepage. Pages outside /dbg-de and /dbg-en (Eurex, status pages) keep their authored links.
 * Unit tests: test/lang-switch.test.mjs.
 */

const HOME = { de: '/dbg-de', en: '/dbg-en' };

/** /dbg-de/Media/ -> /dbg-de/media (also for full URLs, .html, query and hash) */
export function normalizePath(value) {
  const s = String(value || '').trim();
  let path = s;
  try {
    path = new URL(s, 'https://x.invalid').pathname;
  } catch (e) { /* keep */ }
  path = path.replace(/\.html?$/i, '').replace(/\/+$/, '').toLowerCase();
  return path || '/';
}

/**
 * The folder URL of an index page: a DA document named index (/x/index) is served at /x/, next to
 * a page /x (www's IMS "Index" page). /x/index and /x/ -> /x/, anything else null.
 */
export function indexPath(value) {
  const s = String(value || '').trim();
  let path = s;
  try {
    path = new URL(s, 'https://x.invalid').pathname;
  } catch (e) { /* keep */ }
  path = path.replace(/\.html?$/i, '').toLowerCase().replace(/\/index$/, '/');
  return path.length > 1 && path.endsWith('/') ? path.replace(/\/+$/, '/') : null;
}

const langOf = (path) => (/^\/dbg-(de|en)(\/|$)/.exec(path) || [])[1] || null;

/** { de, en } targets for a page path, or null outside the group site */
export function languageTargets(rows, pagePath) {
  const path = normalizePath(pagePath);
  const lang = langOf(path);
  if (!lang) return null;
  const other = lang === 'de' ? 'en' : 'de';
  const list = (rows || []).filter((r) => r && r[lang]);
  // an index page (/x/ or /x/index) takes the row written as one; other pages never do
  const index = indexPath(pagePath);
  const indexRow = index && list.find((r) => indexPath(r[lang]) === index);
  if (indexRow) {
    const to = indexRow[other];
    const there = to ? indexPath(to) || normalizePath(to) : null;
    return { [lang]: index, [other]: there || HOME[other] };
  }
  const row = list.find((r) => !indexPath(r[lang]) && normalizePath(r[lang]) === path);
  const counterpart = row && row[other] ? normalizePath(row[other]) : null;
  return { [lang]: path, [other]: counterpart || HOME[other] };
}

/** the index of the switch item of the page language (labels such as DE, EN); 0 when unknown */
export function activeIndex(labels, lang) {
  const want = String(lang || '').slice(0, 2).toLowerCase();
  const i = (labels || []).findIndex((l) => String(l).trim().toLowerCase() === want);
  return i < 0 ? 0 : i;
}

/** true when the page is part of the group site (/dbg-de, /dbg-en): only then the map is needed */
export const needsLanguageMap = (pagePath) => langOf(normalizePath(pagePath)) !== null;
