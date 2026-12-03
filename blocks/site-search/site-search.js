import { fetchApi, sourceLine } from '../../scripts/api.js';
import {
  BRANDS, TYPES, DATES, prepare, search, highlight, readState, writeState, resultUrl,
  languageView, twinMap, apiQuery, entryFromHit, markWords, apiPageSize, nextApiPage,
} from './search.js';

/*
 * site-search — one full-text search over the published pages of both brands. Reads
 * /api/search-index.json (merged query indexes, docs/api/README.md) once and searches in the
 * browser (search.js): results as you type, highlighted matches, brand and type filters with
 * counts, a date range and the sort order. The query and filters live in the page URL
 * (?q=…&brand=…&type=…&date=…&sort=…), so the header search form can land here.
 * Since order 128 a query of 2 letters or more goes to /api/search (the same ranking, run on the
 * server: on a phone the first result about 500 ms sooner, 1 KB instead of the 42 KB index); the
 * index is still read for browsing without a query, a single letter, and when the API fails.
 * Optional authored rows (key | value): "limit | 20" results per step; "brand | eurex" (or dbg)
 * pre-sets the brand filter when the address names no brand (the Eurex search page).
 */

const LABELS = {
  de: {
    search: 'Suche',
    placeholder: 'Suchbegriff eingeben',
    brand: 'Marke',
    type: 'Art',
    date: 'Zeitraum',
    sort: 'Sortierung',
    any: 'Beliebig',
    dates: { '7d': 'Letzte 7 Tage', '30d': 'Letzte 30 Tage', '1y': 'Letzte 12 Monate' },
    sorts: { relevance: 'Relevanz', date: 'Neueste zuerst' },
    types: {
      page: 'Seite', news: 'News', 'press release': 'Pressemitteilung', circular: 'Rundschreiben', announcement: 'Mitteilung',
    },
    count: (n, ms) => `${n} Treffer in ${ms} ms`,
    loaded: (n, ms, server) => `Index mit ${n} Seiten geladen in ${ms} ms${server ? ` (Server ${server} ms)` : ''}`,
    api: (ms, pages) => `Such-API: Antwort in ${ms} ms (Index mit ${pages} Seiten)`,
    none: (q) => (q ? `Keine Treffer für „${q}“.` : 'Keine Treffer.'),
    loading: 'Suchindex wird geladen …',
    error: 'Die Suche ist gerade nicht verfügbar.',
    missing: (b) => `${b}: noch keine Seiten im Index.`,
    more: 'Weitere Treffer',
    otherLang: 'English',
    reset: 'Filter zurücksetzen',
  },
  en: {
    search: 'Search',
    placeholder: 'Enter a search term',
    brand: 'Brand',
    type: 'Type',
    date: 'Date',
    sort: 'Sort by',
    any: 'Any time',
    dates: { '7d': 'Past 7 days', '30d': 'Past 30 days', '1y': 'Past 12 months' },
    sorts: { relevance: 'Relevance', date: 'Newest first' },
    types: {
      page: 'Page', news: 'News', 'press release': 'Press release', circular: 'Circular', announcement: 'Announcement',
    },
    count: (n, ms) => `${n} ${n === '1' ? 'result' : 'results'} in ${ms} ms`,
    loaded: (n, ms, server) => `Index of ${n} pages loaded in ${ms} ms${server ? ` (server ${server} ms)` : ''}`,
    api: (ms, pages) => `Search API: answer in ${ms} ms (index of ${pages} pages)`,
    none: (q) => (q ? `No results for “${q}”.` : 'No results.'),
    loading: 'Loading the search index …',
    error: 'Search is not available right now.',
    missing: (b) => `${b}: no pages in the index yet.`,
    more: 'More results',
    otherLang: 'Deutsch',
    reset: 'Reset filters',
  },
};

const BRAND_NAMES = { dbg: 'Deutsche Börse Group', eurex: 'Eurex' };

let indexPromise;
/** the index, loaded once per page; resolves to { entries, meta, ms } */
function loadIndex(lang) {
  if (!indexPromise) {
    const start = performance.now();
    // the language map (DA sheet /language-map) pairs German and English twins of a page
    const map = fetch('/language-map.json').then((r) => (r.ok ? r.json() : {})).then((j) => j.data || [])
      .catch(() => []);
    indexPromise = Promise.all([fetchApi('/api/search-index.json'), map]).then(([body, rows]) => ({
      entries: languageView(prepare(body.items || []), lang, twinMap(rows)),
      meta: body.meta || {},
      ms: Math.round(performance.now() - start),
    }));
    indexPromise.catch(() => { indexPromise = undefined; });
  }
  return indexPromise;
}

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  });
  children.flat().forEach((c) => { if (c !== null && c !== undefined) e.append(c); });
  return e;
}

/** text with <mark> around the matched parts (text nodes only, no HTML from the index) */
const marked = (text, words) => highlight(text, words)
  .map((p) => (p.mark ? el('mark', {}, p.text) : document.createTextNode(p.text)));

function readConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [k, v] = [...row.children].map((c) => c.textContent.trim());
    if (k) config[k.toLowerCase()] = v || '';
  });
  return config;
}

function checkboxGroup(name, legend, values, labelFor) {
  const boxes = values.map((value) => {
    const input = el('input', { type: 'checkbox', name, value });
    const count = el('span', { class: 'site-search-count' });
    return {
      value, input, count, label: el('label', {}, input, ' ', labelFor(value), ' ', count),
    };
  });
  const fieldset = el('fieldset', { class: `site-search-${name}` }, el('legend', {}, legend), boxes.map((b) => b.label));
  return { fieldset, boxes };
}

function select(name, label, options) {
  const input = el('select', { name }, options.map(([value, text]) => el('option', { value }, text)));
  return { input, label: el('label', { class: `site-search-${name}` }, el('span', {}, label), input) };
}

export default async function decorate(block) {
  const config = readConfig(block);
  const step = Math.max(5, parseInt(config.limit, 10) || 20);
  const lang = (document.documentElement.lang || 'de').startsWith('de') ? 'de' : 'en';
  const locale = lang === 'de' ? 'de-DE' : 'en-GB';
  const t = LABELS[lang];
  const num = (n) => n.toLocaleString(locale);
  const id = `site-search-${Math.random().toString(36).slice(2, 8)}`;

  const input = el('input', {
    type: 'search', id, name: 'q', placeholder: t.placeholder, autocomplete: 'off', enterkeyhint: 'search',
  });
  const form = el(
    'form',
    { class: 'site-search-form', role: 'search', action: '' },
    el('label', { for: id, class: 'site-search-label' }, t.search),
    input,
  );
  const brands = checkboxGroup('brand', t.brand, BRANDS, (b) => BRAND_NAMES[b]);
  const types = checkboxGroup('type', t.type, TYPES, (v) => t.types[v]);
  const date = select('date', t.date, [['', t.any], ...Object.keys(DATES).map((d) => [d, t.dates[d]])]);
  const sort = select('sort', t.sort, Object.entries(t.sorts));
  const reset = el('button', { type: 'button', class: 'site-search-reset' }, t.reset);
  const filters = el('div', { class: 'site-search-filters' }, brands.fieldset, types.fieldset, date.label, sort.label, reset);
  const status = el('p', { class: 'site-search-status', role: 'status', 'aria-live': 'polite' }, t.loading);
  const timing = el('p', { class: 'site-search-timing' });
  const list = el('ol', { class: 'site-search-results' });
  const more = el('button', { type: 'button', class: 'site-search-more', hidden: true }, t.more);
  const source = el('p', { class: 'site-search-source' });
  const results = el('div', { class: 'site-search-main' }, status, list, more, timing, source);
  block.replaceChildren(form, el('div', { class: 'site-search-body' }, filters, results));

  const defaults = { brands: config.brand ? [config.brand.toLowerCase()] : [] };
  let state = readState(window.location.search, defaults);
  let index;
  let current = { items: [] };
  let shown = 0;

  const formatDate = (sec) => (sec ? new Date(sec * 1000).toLocaleDateString(locale, { dateStyle: 'medium' }) : '');

  function renderItem({ entry }) {
    const { item } = entry;
    const href = resultUrl(item);
    const url = new URL(href);
    return el(
      'li',
      { class: `site-search-result brand-${entry.brand}` },
      el(
        'p',
        { class: 'site-search-result-meta' },
        el('span', { class: 'site-search-result-brand' }, BRAND_NAMES[entry.brand] || entry.brand),
        el('span', { class: 'site-search-result-type' }, t.types[entry.type]),
        entry.other ? el('span', { class: 'site-search-result-lang', lang: lang === 'de' ? 'en' : 'de' }, t.otherLang) : null,
        entry.date ? el('time', { datetime: new Date(entry.date * 1000).toISOString() }, formatDate(entry.date)) : null,
      ),
      // h2: the results follow the page's h1 directly (heading order)
      el('h2', { class: 'site-search-result-title' }, el('a', { href }, marked(item.title || item.path, current.words))),
      item.description ? el('p', { class: 'site-search-result-description' }, marked(item.description, current.words)) : null,
      // order 154: found in the page's text: the part around the first hit, the words marked
      entry.snippet ? el('p', { class: 'site-search-result-snippet' }, marked(entry.snippet, current.words)) : null,
      el('p', { class: 'site-search-result-url' }, `${url.host}${url.pathname}`),
    );
  }

  // order 158: the API answers one shown page at a time (apiPageSize), the next when the visitor
  // asks for more (nextApiPage); until then 50 at once, 35 KB for a broad word
  let controller;
  async function fetchPage(path) {
    controller?.abort();
    controller = new AbortController();
    const start = performance.now();
    const body = await fetchApi(path, { signal: controller.signal });
    return { body, ms: Math.round(performance.now() - start) };
  }

  async function renderMore() {
    for (let next = current.api && nextApiPage({
      loaded: current.items.length, total: current.total, shown, step,
    }); next; next = nextApiPage({
        loaded: current.items.length, total: current.total, shown, step,
      })) {
      // eslint-disable-next-line no-await-in-loop
      const { body } = await fetchPage(apiQuery(state, lang, next.offset, next.limit));
      const got = (body.items || []).map((hit) => ({ entry: entryFromHit(hit) }));
      if (!got.length) break;
      current.items.push(...got);
    }
    const next = current.items.slice(shown, shown + step);
    list.append(...next.map(renderItem));
    shown += next.length;
    more.hidden = shown >= current.total;
  }

  function syncControls() {
    input.value = state.q;
    brands.boxes.forEach((b) => { b.input.checked = state.brands.includes(b.value); });
    types.boxes.forEach((b) => { b.input.checked = state.types.includes(b.value); });
    date.input.value = state.date;
    sort.input.value = state.sort;
  }

  function show(result, ms) {
    current = result;
    [[brands, 'brand'], [types, 'type']].forEach(([group, facet]) => group.boxes.forEach((b) => {
      b.count.textContent = `(${num(current.facets[facet][b.value] || 0)})`;
    }));
    list.replaceChildren();
    shown = 0;
    renderMore();
    status.textContent = current.total
      ? t.count(num(current.total), ms < 1 ? '< 1' : num(Math.round(ms)))
      : t.none(state.q.trim());
    block.dataset.searchMs = ms.toFixed(2);
  }

  async function useIndex() {
    if (!index) {
      index = await loadIndex(lang);
      const notes = (index.meta.missing || []).map((b) => t.missing(BRAND_NAMES[b] || b));
      timing.textContent = [t.loaded(num(index.entries.length), num(index.ms), index.meta.tookMs), ...notes].join(' · ');
      source.textContent = sourceLine(index.meta, locale);
    }
    const start = performance.now();
    const result = search(index.entries, { ...state, lang });
    show({ ...result, api: false }, performance.now() - start);
    block.dataset.searchVia = 'index';
  }

  async function run() {
    const path = apiQuery(state, lang, 0, apiPageSize(step, 0));
    if (path) {
      try {
        const { body, ms } = await fetchPage(path);
        show({
          items: (body.items || []).map((hit) => ({ entry: entryFromHit(hit) })),
          total: body.total,
          facets: body.facets,
          words: markWords(state.q, lang),
          api: true,
        }, ms);
        timing.textContent = t.api(num(ms), num(body.index?.pages || 0));
        source.textContent = sourceLine(body.meta || {}, locale);
        block.dataset.searchVia = 'api';
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return; // a newer query is on its way
        // the API failed: the index answers instead
      }
    }
    await useIndex();
  }

  function update() {
    state = {
      q: input.value,
      brands: brands.boxes.filter((b) => b.input.checked).map((b) => b.value),
      types: types.boxes.filter((b) => b.input.checked).map((b) => b.value),
      date: date.input.value,
      sort: sort.input.value,
    };
    const { pathname, hash } = window.location;
    window.history.replaceState(null, '', `${pathname}${writeState({ ...state, q: state.q.trim() })}${hash}`);
    run().catch((e) => {
      block.classList.add('site-search-failed');
      status.textContent = `${t.error} (${e.message})`;
    });
  }

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(update, 150);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    update();
  });
  filters.addEventListener('change', update);
  reset.addEventListener('click', () => {
    state = { ...readState('', defaults), q: input.value };
    syncControls();
    update();
  });
  more.addEventListener('click', () => { renderMore().catch(() => {}); });
  window.addEventListener('popstate', () => {
    state = readState(window.location.search, defaults);
    syncControls();
    run().catch((e) => {
      block.classList.add('site-search-failed');
      status.textContent = `${t.error} (${e.message})`;
    });
  });

  syncControls();
  try {
    await run();
  } catch (e) {
    block.classList.add('site-search-failed');
    status.textContent = `${t.error} (${e.message})`;
  }
}
