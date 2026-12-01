/**
 * Pure search state of the instrument-search block: the page address (?q=…&type=…) as state and
 * back, the /api/instruments/search query, facet options, the pager and the result line.
 */
import { localeFor, t } from '../../scripts/market.js';

export const FACETS = ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturityYear'];
export const SORTS = ['relevance', 'name', 'maturity'];
const MAX_LIMIT = 100;

/** No query, no filters, sorted by relevance, page 1. */
export function defaultState() {
  return {
    q: '',
    filters: Object.fromEntries(FACETS.map((f) => [f, []])),
    sort: 'relevance',
    page: 1,
  };
}

/** The state of a page address query string (unknown parameters are ignored). */
export function parseState(search) {
  const params = new URLSearchParams(search || '');
  const state = defaultState();
  state.q = (params.get('q') || '').trim();
  FACETS.forEach((facet) => {
    const values = [...new Set(params.getAll(facet).map((v) => v.trim()).filter(Boolean))];
    state.filters[facet] = facet === 'maturityYear'
      ? values.filter((v) => /^\d{4}$/.test(v)).slice(0, 1)
      : values;
  });
  if (SORTS.includes(params.get('sort'))) state.sort = params.get('sort');
  const page = Number.parseInt(params.get('page'), 10);
  if (Number.isFinite(page) && page > 1) state.page = page;
  return state;
}

/** The page address query string of a state ('' for the default state). */
export function pageQuery(state) {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  FACETS.forEach((facet) => (state.filters[facet] || []).forEach((v) => params.append(facet, v)));
  if (state.sort !== 'relevance') params.set('sort', state.sort);
  if (state.page > 1) params.set('page', String(state.page));
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** The /api/instruments/search path of a state; scope 'eurex' pins the venue to Eurex. */
export function apiQuery(state, { limit = 20, scope } = {}) {
  const size = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || 20));
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  FACETS.forEach((facet) => {
    if (facet === 'maturityYear') return;
    const values = facet === 'venue' && scope === 'eurex' ? ['Eurex'] : state.filters[facet] || [];
    values.forEach((v) => params.append(facet, v));
  });
  const [year] = state.filters.maturityYear || [];
  if (year) {
    params.set('maturityFrom', `${year}-01-01`);
    params.set('maturityTo', `${year}-12-31`);
  }
  params.set('sort', state.sort);
  params.set('limit', String(size));
  params.set('offset', String((state.page - 1) * size));
  return `/api/instruments/search?${params}`;
}

/** A new state with the value switched on or off (one maturity year at a time), on page 1. */
export function toggleValue(state, facet, value) {
  const current = state.filters[facet] || [];
  let next;
  if (current.includes(value)) next = current.filter((v) => v !== value);
  else next = facet === 'maturityYear' ? [value] : [...current, value];
  return {
    ...state,
    filters: { ...state.filters, [facet]: next },
    page: 1,
  };
}

/** Options of a facet: by count (years in order), selected values kept even without a count. */
export function facetOptions(counts, selected = [], facet = '') {
  const entries = Object.entries(counts || {}).map(([value, count]) => ({
    value, count: Number(count) || 0, selected: selected.includes(value),
  }));
  selected.filter((v) => !(v in (counts || {}))).forEach((value) => {
    entries.push({ value, count: 0, selected: true });
  });
  const years = facet === 'maturityYear' || entries.every((e) => /^\d{4}$/.test(e.value));
  return entries.sort((a, b) => (years && entries.length
    ? a.value.localeCompare(b.value)
    : b.count - a.count || a.value.localeCompare(b.value)));
}

/**
 * The search to send while someone types, or null: a single letter waits for the next key (it
 * would match nearly everything and is replaced a moment later), an unchanged field sends
 * nothing. A cleared field ('') shows everything again. Enter searches whatever is typed.
 */
export function typedSearch(value, current) {
  const q = String(value || '').trim();
  if (q === current || q.length === 1) return null;
  return q;
}

/** Number of pages for a total. */
export const totalPages = (total, limit) => (total > 0 ? Math.ceil(total / limit) : 0);

/** Page numbers around the current one with first, last and '…' for gaps of two or more. */
export function pagerItems(page, pages) {
  if (pages < 1) return [];
  const from = Math.max(1, Math.min(page - 1, pages - 2));
  const to = Math.min(pages, Math.max(page + 1, 3));
  const shown = new Set([1, pages]);
  for (let p = from; p <= to; p += 1) shown.add(p);
  const sorted = [...shown].sort((a, b) => a - b);
  const items = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev === 2) items.push(prev + 1);
    else if (prev !== undefined && p - prev > 2) items.push('…');
    items.push(p);
  });
  return items;
}

/** "812.345" / "ca. 812.345" (estimated) / "about 812,345". */
export function formatCount(value, lang, estimated = false) {
  const count = new Intl.NumberFormat(localeFor(lang)).format(value || 0);
  if (!estimated) return count;
  return `${String(lang).toLowerCase().startsWith('de') ? 'ca.' : 'about'} ${count}`;
}

/** "1,834,211 results in 87 ms" / "ca. 1.834.211 Treffer in 87 ms" when estimated. */
export function resultSummary(total, tookMs, lang, estimated = false) {
  const count = formatCount(total, lang, estimated);
  const de = String(lang).toLowerCase().startsWith('de');
  const noun = de ? 'Treffer' : `result${total === 1 ? '' : 's'}`;
  const text = `${count} ${noun}`;
  if (tookMs === null || tookMs === undefined) return text;
  return `${text} ${t('inMs', lang, { ms: Math.round(tookMs) })}`;
}
