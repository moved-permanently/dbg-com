/**
 * site-search core, no DOM: full-text search over the merged page index of both brands
 * (/api/search-index.json, docs/api/README.md). prepare() folds the texts once; search()
 * scores, filters and counts facets in one pass. Unit tests: test/site-search.test.mjs.
 *
 * Matching: every query word must match (AND), as a whole word (3), a word prefix (2) or,
 * from three letters, inside a word (1, German compounds: "börse" in "Wertpapierbörse").
 * Field weights: title 5, description 2, path 1. Accents fold ("börse" = "borse"), ß = ss,
 * and ae/oe/ue in a query also match ä/ö/ü ("boerse" finds "Börse").
 */

export const BRANDS = ['dbg', 'eurex'];
export const TYPES = ['page', 'news', 'press release', 'circular'];
export const DATES = { '7d': 7, '30d': 30, '1y': 365 };
export const SORTS = ['relevance', 'date'];

const HOSTS = { dbg: 'https://deutsche-boerse.goeslive.today', eurex: 'https://eurex.goeslive.today' };
const WORD = /[\p{L}\p{N}]/u;
const WEIGHTS = [['title', 5], ['desc', 2], ['path', 1]];

/** lowercase, without accents, ß as ss */
export const fold = (s) => String(s ?? '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

/** the query as words, each a list of spellings to try */
export function terms(q) {
  return fold(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => {
    const plain = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
    return plain === w ? [w] : [w, plain];
  });
}

const isWord = (ch) => ch !== undefined && WORD.test(ch);

/** 3 whole word, 2 word prefix, 1 inside a word (three letters or more), 0 no match */
function quality(text, term) {
  let best = 0;
  let at = text.indexOf(term);
  while (at !== -1 && best < 3) {
    if (!isWord(text[at - 1])) best = Math.max(best, isWord(text[at + term.length]) ? 2 : 3);
    else if (term.length >= 3) best = Math.max(best, 1);
    at = text.indexOf(term, at + 1);
  }
  return best;
}

/** search entries for index items (folded once) */
export function prepare(items = []) {
  return items.filter((item) => item && item.path).map((item) => ({
    item,
    brand: item.brand || 'dbg',
    type: TYPES.includes(item.type) ? item.type : 'page',
    date: Number(item.lastModified) || 0,
    title: fold(item.title),
    desc: fold(item.description),
    path: fold(item.path).replace(/[/_-]+/g, ' '),
  }));
}

/** the language of an index item: its lang, else its language folder, else English for Eurex */
export function entryLang(item = {}) {
  const lang = String(item.lang || '').slice(0, 2).toLowerCase();
  if (lang) return lang;
  const folder = (/^\/[a-z]+-(de|en)(\/|$)/.exec(item.path || '') || [])[1];
  if (folder) return folder;
  return item.brand === 'eurex' ? 'en' : '';
}

/** path -> its other-language twin, both ways, from the language map rows ({ de, en }) */
export function twinMap(rows) {
  const twins = new Map();
  (rows || []).forEach((r) => {
    if (!r || !r.de || !r.en) return;
    twins.set(r.de, r.en);
    twins.set(r.en, r.de);
  });
  return twins;
}

/**
 * The entries a page in `lang` searches: group pages in the page language; a page in the other
 * language only when it has no twin in the index (then marked `other`, ranked after). Eurex
 * (English first; German pages under /ex-de since order 138): its pages in the page language; a
 * German one never in an English search; an English one in a German search unless its German
 * twin is in the index (not marked, as before /ex-de existed).
 */
export function languageView(entries, lang, twins = new Map()) {
  const want = String(lang || '').slice(0, 2).toLowerCase();
  const present = new Set(entries.map((e) => e.item.path));
  return entries.flatMap((entry) => {
    const l = entryLang(entry.item);
    if (!l || !want || l === want) return [{ ...entry, other: false }];
    const twin = twins.get(entry.item.path);
    if (twin && present.has(twin)) return [];
    if (entry.brand === 'eurex') return l === 'de' ? [] : [{ ...entry, other: false }];
    return [{ ...entry, other: true }];
  });
}

function score(entry, words, phrase) {
  let total = 0;
  for (let i = 0; i < words.length; i += 1) {
    let best = 0;
    words[i].forEach((term) => {
      WEIGHTS.forEach(([field, weight]) => {
        const text = entry[field];
        if (text && text.includes(term)) best = Math.max(best, weight * quality(text, term));
      });
    });
    if (!best) return 0;
    total += best;
  }
  if (words.length > 1 && entry.title.includes(phrase)) total += 4;
  return total;
}

/**
 * Results and facet counts for a state { q, brands, types, date, sort }. Facet counts
 * apply the query, the date and the other facet, not their own.
 */
export function search(entries, state = {}, now = Date.now()) {
  const {
    q = '', brands = [], types = [], date = '', sort = 'relevance',
  } = state;
  const words = terms(q);
  const phrase = words.map((w) => w[0]).join(' ');
  const cutoff = DATES[date] ? now / 1000 - DATES[date] * 86400 : 0;
  const facets = {
    brand: Object.fromEntries(BRANDS.map((b) => [b, 0])),
    type: Object.fromEntries(TYPES.map((t) => [t, 0])),
  };
  const items = [];
  entries.forEach((entry) => {
    const s = words.length ? score(entry, words, phrase) : 0;
    if (words.length && !s) return;
    if (cutoff && !(entry.date >= cutoff)) return;
    const inBrand = !brands.length || brands.includes(entry.brand);
    const inType = !types.length || types.includes(entry.type);
    if (inType) facets.brand[entry.brand] = (facets.brand[entry.brand] || 0) + 1;
    if (inBrand) facets.type[entry.type] = (facets.type[entry.type] || 0) + 1;
    if (inBrand && inType) items.push({ entry, score: s });
  });
  const byDate = !words.length || sort === 'date';
  // the page language first (languageView marks the other language), then score or date
  const tier = (x) => (x.entry.other ? 1 : 0);
  items.sort((a, b) => tier(a) - tier(b) || (byDate
    ? b.entry.date - a.entry.date || b.score - a.score
    : b.score - a.score || b.entry.date - a.entry.date));
  return {
    items, total: items.length, facets, words,
  };
}

/** text split into { text, mark } parts, marking the query words where they matched */
export function highlight(text, words = []) {
  const source = String(text ?? '');
  if (!source) return [];
  let norm = '';
  const map = [];
  for (let i = 0; i < source.length; i += 1) {
    const f = fold(source[i]);
    norm += f;
    for (let j = 0; j < f.length; j += 1) map.push(i);
  }
  const ranges = [];
  words.flat().forEach((term) => {
    let at = norm.indexOf(term);
    while (at !== -1) {
      if (!isWord(norm[at - 1]) || term.length >= 3) {
        ranges.push([map[at], map[at + term.length - 1] + 1]);
      }
      at = norm.indexOf(term, at + 1);
    }
  });
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  ranges.forEach(([s, e]) => {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  });
  const parts = [];
  let pos = 0;
  merged.forEach(([s, e]) => {
    if (s > pos) parts.push({ text: source.slice(pos, s), mark: false });
    parts.push({ text: source.slice(s, e), mark: true });
    pos = e;
  });
  if (pos < source.length) parts.push({ text: source.slice(pos), mark: false });
  return parts;
}

/**
 * the search state from a query string; unknown values are dropped. `defaults.brands` (the
 * block's `brand` row) applies when the query names no brand.
 */
export function readState(query = '', defaults = {}) {
  const params = new URLSearchParams(query);
  const named = params.getAll('brand');
  const date = params.get('date') || '';
  const sort = params.get('sort');
  return {
    q: params.get('q') || '',
    brands: (named.length ? named : defaults.brands || []).filter((b) => BRANDS.includes(b)),
    types: params.getAll('type').filter((t) => TYPES.includes(t)),
    date: DATES[date] ? date : '',
    sort: SORTS.includes(sort) ? sort : 'relevance',
  };
}

/** the query string ('' or '?…') for a search state */
export function writeState(state = {}) {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  (state.brands || []).forEach((b) => params.append('brand', b));
  (state.types || []).forEach((t) => params.append('type', t));
  if (state.date) params.set('date', state.date);
  if (state.sort && state.sort !== 'relevance') params.set('sort', state.sort);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** the page on its own brand host */
export function resultUrl(item = {}) {
  if (/^https:\/\/[^/]+\.goeslive\.today\//i.test(item.url || '')) return item.url;
  return `${HOSTS[item.brand] || HOSTS.dbg}${item.path || '/'}`;
}

const INVISIBLE = /[\p{Cc}\p{Cf}]/u;

/**
 * the /api/search address for a state (order 128: the block asks the API for a query of 2
 * letters or more, the same ranking on the server), or null when the state is for the local
 * index: an empty or one-letter query (browsing), or one the API refuses (long, odd characters)
 */
export function apiQuery(state = {}, lang = 'de', offset = 0, limit = 20) {
  const q = String(state.q || '').trim().replace(/\s+/g, ' ');
  if (!q || q.length > 100 || INVISIBLE.test(q)) return null;
  if ((q.match(/[\p{L}\p{N}]/gu) || []).length < 2 || terms(q).length > 8) return null;
  const params = new URLSearchParams({
    q, lang: String(lang).startsWith('de') ? 'de' : 'en', limit: String(limit), offset: String(offset),
  });
  const brands = (state.brands || []).filter((b) => BRANDS.includes(b));
  if (brands.length === 1) params.set('brand', brands[0]);
  (state.types || []).forEach((t) => params.append('type', t));
  if (state.date) params.set('date', state.date);
  if (state.sort && state.sort !== 'relevance') params.set('sort', state.sort);
  return `/api/search?${params}`;
}

/** an /api/search hit as the entry the block renders (as prepare() and languageView() make it) */
export function entryFromHit(hit = {}) {
  const item = {
    path: hit.path,
    url: hit.url,
    title: hit.title,
    description: hit.description,
    brand: hit.brand,
    lang: hit.lang,
    type: hit.type,
  };
  return {
    item,
    brand: hit.brand || 'dbg',
    type: TYPES.includes(hit.type) ? hit.type : 'page',
    date: hit.date ? Date.parse(hit.date) / 1000 : 0,
    other: Boolean(hit.other),
  };
}
