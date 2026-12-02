/**
 * The DE/EN switch: each language link goes to the page's counterpart from the site's language
 * map (the DA sheet /language-map, columns de and en), else to the other language's homepage.
 * The group (/dbg-de, /dbg-en) and, since order 137, Eurex (/ex-de, /ex-en) each from its own
 * map; pages outside those folders (status pages) keep their authored links.
 * Unit tests: test/lang-switch.test.mjs, test/eurex-lang-switch.test.mjs.
 */

/** the language folders: their prefix and homepages */
const SITES = {
  dbg: { de: '/dbg-de', en: '/dbg-en' },
  ex: { de: '/ex-de', en: '/ex-en' },
};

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

/** { site, lang } of a path in a language folder (/dbg-de/…, /ex-en/…), else null */
function folderOf(path) {
  const m = /^\/(dbg|ex)-(de|en)(\/|$)/.exec(path || '');
  return m ? { site: m[1], lang: m[2] } : null;
}

const langOf = (path) => {
  const f = folderOf(path);
  return f && f.site === 'dbg' ? f.lang : null;
};

/** the twin lookup within one site's folders (the group's is languagePair) */
function pairIn(rows, pagePath, site) {
  const path = normalizePath(pagePath);
  const f = folderOf(path);
  if (!f || f.site !== site) return null;
  const { lang } = f;
  const other = lang === 'de' ? 'en' : 'de';
  const inSite = (v) => folderOf(normalizePath(v))?.site === site;
  const list = (rows || []).filter((r) => r && r[lang] && inSite(r[lang]));
  // an index page (/x/ or /x/index) takes the row written as one; other pages never do
  const index = indexPath(pagePath);
  const indexRow = index && list.find((r) => indexPath(r[lang]) === index);
  if (indexRow) {
    const to = indexRow[other];
    return to && inSite(to) ? { [lang]: index, [other]: indexPath(to) || normalizePath(to) } : null;
  }
  const row = list.find((r) => !indexPath(r[lang]) && normalizePath(r[lang]) === path);
  if (!row || !row[other] || !inSite(row[other])) return null;
  return { [lang]: path, [other]: normalizePath(row[other]) };
}

/**
 * { de, en }: the page and its twin from the language map, or null when the map has no twin for
 * it (or it is outside the group site). Shared with the dbg-edge Worker, which writes the hreflang
 * alternates from it (order 134), so the switch and the alternates always name the same twin.
 */
export function languagePair(rows, pagePath) {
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
    return to ? { [lang]: index, [other]: indexPath(to) || normalizePath(to) } : null;
  }
  const row = list.find((r) => !indexPath(r[lang]) && normalizePath(r[lang]) === path);
  return row && row[other] ? { [lang]: path, [other]: normalizePath(row[other]) } : null;
}

/**
 * { de, en } targets for a page path, or null outside the language folders: the twin, else the
 * other language's homepage of the same site (group or Eurex)
 */
export function languageTargets(rows, pagePath) {
  const path = normalizePath(pagePath);
  const f = folderOf(path);
  if (!f) return null;
  const { site, lang } = f;
  // the group keeps its shared lookup (languagePair, also the Worker's), and a twin outside the
  // group's folders never counts; Eurex looks up within its own folders
  const raw = site === 'dbg' ? languagePair(rows, pagePath) : pairIn(rows, pagePath, site);
  const other = lang === 'de' ? 'en' : 'de';
  const pair = raw && folderOf(raw[other])?.site === site ? raw : null;
  if (pair) return pair;
  const index = indexPath(pagePath);
  const isIndexRow = (r) => r && r[lang] && indexPath(r[lang]) === index;
  const self = index && (rows || []).some(isIndexRow) ? index : path;
  return { [lang]: self, [other]: SITES[site][other] };
}

/** the index of the switch item of the page language (labels such as DE, EN); 0 when unknown */
export function activeIndex(labels, lang) {
  const want = String(lang || '').slice(0, 2).toLowerCase();
  const i = (labels || []).findIndex((l) => String(l).trim().toLowerCase() === want);
  return i < 0 ? 0 : i;
}

/** true when the page is in a language folder (group or Eurex): only then the map is needed */
export const needsLanguageMap = (pagePath) => folderOf(normalizePath(pagePath)) !== null;
