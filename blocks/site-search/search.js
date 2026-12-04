/**
 * site-search core, no DOM: full-text search over the merged page index of both brands
 * (/api/search-index.json, docs/api/README.md). prepare() folds the texts once; search()
 * scores, filters and counts facets in one pass. Unit tests: test/site-search.test.mjs.
 *
 * Matching: every query word must match (AND), as a whole word (3), a word prefix (2) or,
 * from three letters, inside a word (1, German compounds: "börse" in "Wertpapierbörse").
 * Field weights: title 5, description 2, path 1. Accents fold ("börse" = "borse"), ß = ss,
 * and ae/oe/ue in a query also match ä/ö/ü ("boerse" finds "Börse").
 *
 * German (order 153, a search with lang de only; English stays as above): each query word also
 * matches as its stem (one ending of -en, -er, -es, -e, -s off, at least 4 letters left) followed
 * by an inflection ("Hauptversammlungen" finds "Hauptversammlung", "Anleihe" finds "Anleihen"),
 * scored a little below the word itself; and a word no page has is split into known words
 * ("Kapitalmarkttag": the Kapitalmarkt pages, as "tag" is too short to search alone;
 * "Terminkontrakt": pages with Kontrakt, those with Termin too first): the last part must match
 * (at half), a first part adds a quarter. A word inside a longer
 * one already matched ("Kapitalmarkt" finds "Kapitalmarkttag").
 *
 * Body text (order 154, the API only): `bodyHits` in the state, per query word the paths whose
 * page text matches it (the Worker's full-text table in D1). A word found only there scores 1,
 * below every title and description match; such a result is marked `body`, and snippet() cuts
 * its text around the first hit. Without bodyHits (the block's own index) nothing changes.
 */

export const BRANDS = ['dbg', 'eurex'];
export const TYPES = ['page', 'news', 'press release', 'circular', 'announcement'];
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

const SUFFIXES = ['en', 'er', 'es', 'e', 's'];
const INFLECTIONS = new Set(['', 'e', 'en', 'n', 'er', 'ern', 'es', 's', 'ens', 'em']);
const isGerman = (lang) => String(lang || '').toLowerCase().startsWith('de');

/** a folded German word without one inflection ending (the stem keeps 4 letters or more) */
export function germanStem(word) {
  const w = String(word || '');
  if (w.length < 5) return w;
  const end = SUFFIXES.find((x) => w.endsWith(x) && w.length - x.length >= 4);
  return end ? w.slice(0, -end.length) : w;
}

const vocabularies = new WeakMap();

/** every word of the entries' fields (for compound splitting; kept per entries list) */
export function vocabulary(entries = []) {
  if (vocabularies.has(entries)) return vocabularies.get(entries);
  const words = new Set();
  entries.forEach((e) => ['title', 'desc', 'path'].forEach((field) => {
    String(e[field] || '').split(/[^\p{L}\p{N}]+/u).forEach((w) => { if (w) words.add(w); });
  }));
  vocabularies.set(entries, words);
  return words;
}

const knownForm = (x, vocab) => [...INFLECTIONS].some((end) => vocab.has(x + end));

/**
 * the parts of a compound no page has, as known words: the longest known head (a linking s
 * allowed) and the rest when it is known too (a rest under 4 letters is not searched alone);
 * [] when a page has the word or no split is found
 */
export function compoundParts(word, vocab) {
  const w = String(word || '');
  if (w.length < 8) return [];
  const stem = germanStem(w);
  if ([...vocab].some((v) => v.includes(stem))) return [];
  for (let i = w.length - 3; i >= 4; i -= 1) {
    const head = w.slice(0, i);
    const tail = w.slice(i);
    let h = null;
    if (knownForm(head, vocab)) h = head;
    else if (head.endsWith('s') && head.length > 4 && knownForm(head.slice(0, -1), vocab)) h = head.slice(0, -1);
    if (h) {
      if (tail.length < 4) return [h];
      if (knownForm(tail, vocab) || knownForm(germanStem(tail), vocab)) return [h, tail];
    }
  }
  return [];
}

/** 2.5 the stem with an inflection as a whole word, 1.5 a word prefix, 0.75 inside (5+), 0 none */
function stemQuality(text, base) {
  let best = 0;
  let at = text.indexOf(base);
  while (at !== -1 && best < 2.5) {
    if (!isWord(text[at - 1])) {
      let end = at + base.length;
      while (isWord(text[end])) end += 1;
      best = Math.max(best, INFLECTIONS.has(text.slice(at + base.length, end)) ? 2.5 : 1.5);
    } else if (base.length >= 5) best = Math.max(best, 0.75);
    at = text.indexOf(base, at + 1);
  }
  return best;
}

/** the words to mark in a result: the spellings and, for a German search, their stems */
export function markWords(q, lang) {
  return terms(q).map((w) => (isGerman(lang) ? [...new Set([...w, ...w.map(germanStem)])] : w));
}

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

/**
 * an IR announcement detail (order 167: ad-hoc, voting rights, other regulatory; DE and EN), one
 * segment under its list. The import plan copies about 1,000 of them from www; the query index's
 * path rule (helix-query.yaml) knows no such type, so it is derived here.
 */
const ANNOUNCEMENT = /^\/dbg-(?:de\/investor-relations\/mitteilungen-und-services\/(?:ad-hoc-meldungen|stimmrechtsmitteilungen|sonstige-regulatorische-meldungen)|en\/investor-relations\/announcements-and-services\/(?:ad-hoc-announcements|notifications-of-major-holdings|other-regulatory-announcements))\/[a-z0-9-]+$/;
export const announcementPath = (path) => ANNOUNCEMENT.test(String(path || ''));
/** a German Eurex circular (order 203: the query index types the English ones by their path) */
const CIRCULAR_DE = /^\/ex-de\/ressourcen\/rundschreiben\/[a-z0-9-]+$/;
export const circularPath = (path) => CIRCULAR_DE.test(String(path || ''));

/** search entries for index items (folded once) */
export function prepare(items = []) {
  return items.filter((item) => item && item.path).map((item) => ({
    item,
    brand: item.brand || 'dbg',
    // eslint-disable-next-line no-nested-ternary
    type: announcementPath(item.path) ? 'announcement'
      : (circularPath(item.path) && 'circular') || (TYPES.includes(item.type) ? item.type : 'page'),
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

/** the best weighted stem quality of a base over the fields */
function stemScore(entry, base) {
  let best = 0;
  WEIGHTS.forEach(([field, weight]) => {
    const text = entry[field];
    if (text && text.includes(base)) best = Math.max(best, weight * stemQuality(text, base));
  });
  return best;
}

/** what a word found only in the page text scores (below a description match, 1.5 or more) */
export const BODY_SCORE = 1;

/** { s, body }: the score (0: no match) and whether a word matched only in the body */
function score(entry, words, phrase, forms = [], bodyHits = null) {
  let total = 0;
  let body = false;
  for (let i = 0; i < words.length; i += 1) {
    let best = 0;
    words[i].forEach((term) => {
      WEIGHTS.forEach(([field, weight]) => {
        const text = entry[field];
        if (text && text.includes(term)) best = Math.max(best, weight * quality(text, term));
      });
    });
    const form = forms[i];
    if (form) {
      form.stems.forEach((base) => { best = Math.max(best, stemScore(entry, base)); });
      if (form.parts.length) {
        // the last part names the thing (a Terminkontrakt is a Kontrakt): it must match, at
        // half; a first part adds a quarter
        const last = stemScore(entry, germanStem(form.parts[form.parts.length - 1]));
        const first = form.parts.length > 1 ? stemScore(entry, germanStem(form.parts[0])) : 0;
        if (last) best = Math.max(best, 0.5 * last + 0.25 * first);
      }
    }
    if (!best && bodyHits?.[i]?.has(entry.item.path)) {
      best = BODY_SCORE;
      body = true;
    }
    if (!best) return { s: 0, body: false };
    total += best;
  }
  if (words.length > 1 && entry.title.includes(phrase)) total += 4;
  return { s: total, body };
}

/**
 * the German forms of each query word: its stems and, when no entry has the word or a stem, the
 * parts of the compound (from the entries' words)
 */
export function germanForms(entries, words) {
  let vocab = null;
  return words.map((w) => {
    const stems = [...new Set(w.map(germanStem))].filter((x) => !w.includes(x));
    const all = [...w, ...stems];
    const found = entries.some((e) => all.some((t) => e.title.includes(t)
      || e.desc.includes(t) || e.path.includes(t)));
    // only a long word can be a compound of two known words
    if (found || w[w.length - 1].length < 8) return { stems, parts: [] };
    vocab = vocab || vocabulary(entries);
    return { stems, parts: compoundParts(w[w.length - 1], vocab) };
  });
}

/**
 * Results and facet counts for a state { q, brands, types, date, sort, lang }. Facet counts
 * apply the query, the date and the other facet, not their own. lang de adds the German forms.
 */
/** the query's words (spellings) and, for German, each word's stems and compound parts */
export function queryForms(entries, q, lang) {
  const words = terms(q);
  return { words, forms: isGerman(lang) && words.length ? germanForms(entries, words) : [] };
}

export function search(entries, state = {}, now = Date.now()) {
  const {
    q = '', brands = [], types = [], date = '', sort = 'relevance', lang = '', bodyHits = null,
  } = state;
  const { words: plain, forms } = state.forms
    ? { words: terms(q), forms: state.forms } : queryForms(entries, q, lang);
  const words = plain;
  const phrase = words.map((w) => w[0]).join(' ');
  const cutoff = DATES[date] ? now / 1000 - DATES[date] * 86400 : 0;
  const facets = {
    brand: Object.fromEntries(BRANDS.map((b) => [b, 0])),
    type: Object.fromEntries(TYPES.map((t) => [t, 0])),
  };
  const items = [];
  entries.forEach((entry) => {
    const { s, body } = words.length
      ? score(entry, words, phrase, forms, bodyHits) : { s: 0, body: false };
    if (words.length && !s) return;
    if (cutoff && !(entry.date >= cutoff)) return;
    const inBrand = !brands.length || brands.includes(entry.brand);
    const inType = !types.length || types.includes(entry.type);
    if (inType) facets.brand[entry.brand] = (facets.brand[entry.brand] || 0) + 1;
    if (inBrand) facets.type[entry.type] = (facets.type[entry.type] || 0) + 1;
    if (inBrand && inType) items.push({ entry, score: s, ...(body ? { body: true } : {}) });
  });
  const byDate = !words.length || sort === 'date';
  // by relevance the announcements and circulars after every editorial page, also one in the
  // other language (order 167: about 1,000 notices must not push the Dividende or Hauptversammlung
  // pages down; order 203: the same for about 220 Eurex circulars); within each, the page language
  // first (languageView marks the other language), then score or date
  const tier = (x) => (!byDate && ['announcement', 'circular'].includes(x.entry.type) ? 2 : 0)
    + (x.entry.other ? 1 : 0);
  items.sort((a, b) => tier(a) - tier(b) || (byDate
    ? b.entry.date - a.entry.date || b.score - a.score
    : b.score - a.score || b.entry.date - a.entry.date));
  return {
    items,
    total: items.length,
    facets,
    // the words to mark: with the German stems and parts
    words: forms.length ? words.map((w, i) => [...w, ...forms[i].stems, ...forms[i].parts]) : words,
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
 * a short part of a page text around the first hit of the words (order 154): about 160
 * characters, cut at words, … where cut; { text, marks: [[start, end]] } or null without a hit
 */
export function snippet(text, words = [], radius = 75) {
  const source = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!source) return null;
  const parts = highlight(source, words);
  let at = 0;
  const first = parts.find((p) => { if (p.mark) return true; at += p.text.length; return false; });
  if (!first) return null;
  let start = Math.max(0, at - radius);
  let end = Math.min(source.length, at + first.text.length + radius);
  if (start > 0) start = source.indexOf(' ', start) + 1 || start;
  if (end < source.length) end = Math.max(at + first.text.length, source.lastIndexOf(' ', end));
  const core = source.slice(start, end).trim();
  const lead = start > 0 ? '…' : '';
  const out = `${lead}${core}${end < source.length ? '…' : ''}`;
  const marks = [];
  let pos = lead.length;
  highlight(core, words).forEach((p) => {
    if (p.mark) marks.push([pos, pos + p.text.length]);
    pos += p.text.length;
  });
  return { text: out, marks };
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

/** the last offset /api/search takes, and the most it answers at once (SEARCH_LIMITS there) */
export const API_MAX_OFFSET = 500;
const API_MAX_LIMIT = 50;

/**
 * how many results the block asks /api/search for (order 158): one shown page (the step, 20 to
 * 50), so a broad word answers a small page; at the last offset the most, so the block reaches
 * as far as it did asking for 50 at once (result 550)
 */
export function apiPageSize(step, offset) {
  if (offset >= API_MAX_OFFSET) return API_MAX_LIMIT;
  return Math.min(API_MAX_LIMIT, Math.max(20, Number(step) || 20));
}

/**
 * the next request when the next shown page needs results not loaded yet: { offset, limit }, or
 * null (enough loaded, all loaded, or past the API's last offset)
 */
export function nextApiPage({
  loaded, total, shown, step,
}) {
  if (loaded >= total || loaded >= shown + step || loaded > API_MAX_OFFSET) return null;
  return { offset: loaded, limit: apiPageSize(step, loaded) };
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
    // order 154: the text around the first body hit (the API's), or null
    snippet: hit.snippet && typeof hit.snippet.text === 'string' ? hit.snippet.text : null,
  };
}
