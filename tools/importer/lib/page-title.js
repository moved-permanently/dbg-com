/**
 * The page's title (order 171b). www titles the board CVs with their section's name (og:title
 * "Aufsichtsrat" on /cv-kozmiensky, whose h1 is "Sigrid Kozmiensky"), so the site search listed
 * 14 hits called "Aufsichtsrat". When the title is the name of a page the page hangs under (a
 * breadcrumb ancestor, or the navigation's entry for another page in the page's own folder: the
 * CVs sit beside the Aufsichtsrat page) and the h1 names something else (it does not contain the
 * title), the title is the h1. A page titled with its own name keeps it: its own entry is no
 * other page. A title in lower case only (a keyword, an address: the Brexit pages' "brexit")
 * is the h1 too (order 192).
 */
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const key = (s) => norm(s).toLowerCase();

function pathOf(href) {
  let p = String(href || '');
  try { p = new URL(p, 'https://www.deutsche-boerse.com').pathname; } catch (e) { return ''; }
  return p.replace(/\.html?$/i, '').replace(/\/+$/, '').toLowerCase();
}

const folder = (p) => p.replace(/\/[^/]*$/, '');

export function pageTitle({
  title, h1, path, crumbs = [], nav = [],
} = {}) {
  // an unchanged title stays exactly as given
  const given = String(title ?? '');
  const own = norm(title);
  const head = norm(h1);
  if (!own || !head) return given;
  // a title without a capital letter is a keyword or an address, not a title (order 192: the
  // Brexit pages are titled "brexit", explainers "exchange-markets"): the page takes its h1
  if (/\p{L}/u.test(own) && own === own.toLowerCase() && head !== head.toLowerCase()) return head;
  if (key(head).includes(key(own))) return given;
  const self = pathOf(path);
  const other = (l) => pathOf(l.href) !== self;
  const sections = [
    ...crumbs.filter(other),
    ...nav.filter((l) => other(l) && folder(pathOf(l.href)) === folder(self)),
  ];
  return sections.some((l) => key(l.label) === key(own)) ? head : given;
}

export default pageTitle;
