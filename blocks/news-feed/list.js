/**
 * news-feed option `search` (order 101), no DOM: the www IR list pages' search field, result
 * count and paging, client-side over the feed's items; the state is in the address (?q=, page=).
 * Unit tests: test/news-feed-list.test.mjs.
 */

const isEnglish = (lang) => /^en\b/i.test(String(lang || ''));

/** the option row's value: 'on' (field, count and pages), 'pages' (count and pages), else '' */
export function searchOption(value) {
  const v = String(value || '').trim().toLowerCase();
  if (['on', 'yes', 'true', 'search'].includes(v)) return 'on';
  if (v === 'pages') return 'pages';
  return '';
}

/** { q, page } from the address' search part */
export function listState(search) {
  const params = new URLSearchParams(String(search || ''));
  const page = parseInt(params.get('page'), 10);
  return { q: (params.get('q') || '').trim(), page: Number.isNaN(page) || page < 1 ? 1 : page };
}

/** the address' search part for a state: q and page set (page 1 and an empty q left out) */
export function listSearch({ q, page }, search) {
  const params = new URLSearchParams(String(search || ''));
  params.delete('q');
  params.delete('page');
  if (String(q || '').trim()) params.set('q', String(q).trim());
  if (page > 1) params.set('page', String(page));
  const s = params.toString();
  return s ? `?${s}` : '';
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** the items whose title or tags hold every word of the query (case and accents ignored) */
export function filterItems(items, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = Array.isArray(items) ? items : [];
  if (!words.length) return list;
  return list.filter((item) => {
    const text = fold([item.title, ...(item.tags || [])].join(' '));
    return words.every((w) => text.includes(w));
  });
}

/** the page (kept within 1…pages) and its item range for a number of items */
export function pageSlice(total, page, size) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, size)));
  const p = Math.min(Math.max(1, page), pages);
  return {
    page: p, pages, start: (p - 1) * size, end: Math.min(total, p * size),
  };
}

/** the pager as on www: all pages up to 7, else the first, the last and those around the current */
export function pagerItems(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, '…', pages];
  if (page >= pages - 3) return [1, '…', pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, '…', page - 1, page, page + 1, '…', pages];
}

const LABELS = {
  de: {
    field: 'Meldungen durchsuchen',
    placeholder: 'Vertrauen in Märkte finden.',
    search: 'Suchen',
    reset: 'Reset',
    pages: 'Seiten',
    previous: 'Vorherige Seite',
    next: 'Nächste Seite',
    page: (n) => `Seite ${n}`,
    none: 'Keine Meldungen gefunden.',
    one: 'Ergebnis',
    many: 'Ergebnisse',
    of: 'von',
    manyOf: 'Ergebnissen',
  },
  en: {
    field: 'Search the announcements',
    placeholder: 'Find trust in markets.',
    search: 'Search',
    reset: 'Reset',
    pages: 'Pages',
    previous: 'Previous page',
    next: 'Next page',
    page: (n) => `Page ${n}`,
    none: 'No announcements found.',
    one: 'result',
    many: 'results',
    of: 'of',
    manyOf: 'results',
  },
};

/** the list's texts in the page language (German unless the page is English) */
export const listLabels = (lang) => (isEnglish(lang) ? LABELS.en : LABELS.de);

/**
 * "43 Ergebnisse" / "1 result"; with the API's total when the list holds fewer items (the last
 * 12 months of the archive, order 117): "91 von 3.571 Ergebnissen" / "91 of 3,571 results"
 */
export function countLabel(n, lang, total) {
  const l = listLabels(lang);
  const num = (x) => new Intl.NumberFormat(isEnglish(lang) ? 'en-GB' : 'de-DE').format(x);
  if (Number.isFinite(total) && total > n) return `${num(n)} ${l.of} ${num(total)} ${l.manyOf}`;
  return `${num(n)} ${n === 1 ? l.one : l.many}`;
}
