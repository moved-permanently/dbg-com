/**
 * Shared helpers for the data blocks (index-snapshot, index-table, price-chart, futures-prices,
 * instrument-search): labels in German and English, number and time formatting, sorting and
 * polling while the tab is visible. Data comes from fetchApi() in ./api.js.
 */
import { fetchApi, sourceLine } from './api.js';

const DASH = '–';
const MINUS = '−';

const LABELS = {
  de: {
    loading: 'Daten werden geladen …',
    error: 'Die Daten sind gerade nicht verfügbar.',
    retry: 'Wir versuchen es gleich noch einmal.',
    up: 'gestiegen',
    down: 'gefallen',
    flat: 'unverändert',
    name: 'Name',
    last: 'Letzter',
    change: 'Veränderung',
    changePercent: 'Veränd. %',
    dayRange: 'Tagesspanne',
    time: 'Zeit',
    prevClose: 'Vortagesschluss',
    points: 'Pkt.',
    volume: 'Volumen',
    turnover: 'Umsatz',
    constituents: '{name}-Werte',
    sortBy: 'Sortieren nach {col}',
    expiry: 'Fälligkeit',
    bid: 'Geld',
    bidSize: 'Geld Stk.',
    ask: 'Brief',
    askSize: 'Brief Stk.',
    openInterest: 'Open Interest',
    settlement: 'Settlement',
    trades: 'Abschlüsse',
    figuresReport: 'Volumen, Open Interest und Abschlüsse: Eurex-Bericht für den Handelstag {date}',
    futuresCaption: '{name} ({product}) in {currency}',
    chartTitle: '{name} im Tagesverlauf',
    chartSummary: '{name} im Tagesverlauf von {from} bis {to}: Eröffnung {open}, Hoch {high}, Tief {low}, zuletzt {last} ({percent} zum Vortagesschluss {prevClose}).',
    chartValues: 'Werte als Tabelle',
    query: 'ISIN, WKN oder Name',
    search: 'Suchen',
    filters: 'Filter',
    type: 'Produkttyp',
    issuer: 'Emittent',
    underlying: 'Basiswert',
    currency: 'Währung',
    venue: 'Handelsplatz',
    maturityYear: 'Fälligkeitsjahr',
    maturity: 'Fälligkeit',
    strike: 'Basispreis',
    anyYear: 'Alle Jahre',
    sort: 'Sortierung',
    relevance: 'Relevanz',
    inMs: 'in {ms} ms',
    showMore: 'Alle {count} anzeigen',
    showLess: 'Weniger anzeigen',
    removeFilter: 'Filter entfernen: {value}',
    activeFilters: 'Aktive Filter',
    resultsCaption: 'Suchergebnisse',
    noResults: 'Keine Treffer. Ändern Sie die Suche oder setzen Sie die Filter zurück.',
    reset: 'Filter zurücksetzen',
    testData: 'Testdaten',
    testDataNote: 'Mit „Testdaten“ markierte Zeilen sind für die Demo erfunden (Emittenten und ISINs ausgedacht).',
    previous: 'Zurück',
    next: 'Weiter',
    page: 'Seite {page}',
    pages: 'Seiten',
    eurexOnly: 'Nur Eurex-Produkte',
    tooBroad: 'Zu viele Treffer für diese Sortierung. Grenzen Sie die Suche mit Filtern oder weiteren Wörtern ein oder sortieren Sie nach Relevanz.',
    sortRelevance: 'Nach Relevanz sortieren',
  },
  en: {
    loading: 'Loading data …',
    error: 'The data is not available right now.',
    retry: 'We will try again shortly.',
    up: 'up',
    down: 'down',
    flat: 'unchanged',
    name: 'Name',
    last: 'Last',
    change: 'Change',
    changePercent: 'Change %',
    dayRange: 'Day range',
    time: 'Time',
    prevClose: 'Previous close',
    points: 'pts',
    volume: 'Volume',
    turnover: 'Turnover',
    constituents: '{name} constituents',
    sortBy: 'Sort by {col}',
    expiry: 'Expiry',
    bid: 'Bid',
    bidSize: 'Bid size',
    ask: 'Ask',
    askSize: 'Ask size',
    openInterest: 'Open interest',
    settlement: 'Settlement',
    trades: 'Trades',
    figuresReport: 'Volume, open interest and trades: Eurex report for the business date {date}',
    futuresCaption: '{name} ({product}) in {currency}',
    chartTitle: '{name} intraday',
    chartSummary: '{name} intraday from {from} to {to}: open {open}, high {high}, low {low}, last {last} ({percent} against the previous close of {prevClose}).',
    chartValues: 'Values as a table',
    query: 'ISIN, WKN or name',
    search: 'Search',
    filters: 'Filters',
    type: 'Type',
    issuer: 'Issuer',
    underlying: 'Underlying',
    currency: 'Currency',
    venue: 'Venue',
    maturityYear: 'Maturity year',
    maturity: 'Maturity',
    strike: 'Strike',
    anyYear: 'Any year',
    sort: 'Sort by',
    relevance: 'Relevance',
    inMs: 'in {ms} ms',
    showMore: 'Show all {count}',
    showLess: 'Show fewer',
    removeFilter: 'Remove filter: {value}',
    activeFilters: 'Active filters',
    resultsCaption: 'Search results',
    noResults: 'No results. Change the search or clear the filters.',
    reset: 'Clear filters',
    testData: 'test data',
    testDataNote: 'Rows marked “test data” are invented for the demo (made-up issuers and ISINs).',
    previous: 'Previous',
    next: 'Next',
    page: 'Page {page}',
    pages: 'Pages',
    eurexOnly: 'Eurex products only',
    tooBroad: 'Too many results for this sort order. Narrow the search with filters or more words, or sort by relevance.',
    sortRelevance: 'Sort by relevance',
  },
};

const isGerman = (lang) => String(lang || '').toLowerCase().startsWith('de');

/** The number and date locale for a document language. */
export const localeFor = (lang) => (isGerman(lang) ? 'de-DE' : 'en-GB');

/** A label in the document language, with {placeholders} filled from vars. */
export function t(key, lang, vars = {}) {
  const text = LABELS[isGerman(lang) ? 'de' : 'en'][key];
  if (text === undefined) return key;
  return text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all));
}

const missing = (value) => value === null || value === undefined || Number.isNaN(Number(value)) || value === '';
const minus = (text) => text.replace(/^-/, MINUS);

/** 25.373,68 / 25,373.68 with a fixed number of decimals; a dash when there is no value. */
export function formatNumber(value, locale, digits = 2) {
  if (missing(value)) return DASH;
  return minus(new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value));
}

/** +2,15 / −67,56 / 0,00 */
export function formatSigned(value, locale, digits = 2) {
  if (missing(value)) return DASH;
  return minus(new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero',
  }).format(value));
}

/** +0,92 % / −0,27 %: value is already in percent. */
export function formatPercent(value, locale, digits = 2) {
  if (missing(value)) return DASH;
  return minus(new Intl.NumberFormat(locale, {
    style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero',
  }).format(value / 100));
}

/** 7,73 Mio. / 1.49bn */
export function formatCompact(value, locale) {
  if (missing(value)) return DASH;
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(value);
}

/** 17:50 in the visitor's time zone (or the one given). */
export function formatTime(iso, locale, timeZone) {
  if (!iso) return DASH;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return DASH;
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone }).format(date);
}

/** Dez. 2026 / Dec 2026 from 2026-12 (or a full date). */
export function formatMonth(value, locale) {
  const match = /^(\d{4})-(\d{2})/.exec(value || '');
  if (!match) return DASH;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 15));
  return new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

/** The most decimals among the prices (0 to 4), so one product's column lines up. */
export function decimalsFor(values) {
  return values.reduce((most, value) => {
    if (missing(value)) return most;
    const [, fraction = ''] = String(Number(value)).split('.');
    return Math.min(4, Math.max(most, fraction.length));
  }, 0);
}

/** products quoted with a fixed number of decimals (Euro-Bund: hundredths) */
const PRODUCT_DECIMALS = { FGBL: 2 };

/** decimals for one product's prices or changes: its fixed minimum, else what the values show */
export function productDecimals(product, values) {
  const fixed = PRODUCT_DECIMALS[String(product || '').toUpperCase()] || 0;
  return Math.max(fixed, decimalsFor(values || []));
}

/** up, down or flat */
export function trend(change) {
  if (missing(change) || Number(change) === 0) return 'flat';
  return Number(change) > 0 ? 'up' : 'down';
}

export const ARROWS = { up: '▲', down: '▼', flat: '▶' };

/** A sorted copy of items by key; strings by locale, missing values always last. */
export function sortItems(items, key, order = 'desc', locale = 'en-GB') {
  const dir = order === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    const xMissing = x === null || x === undefined;
    const yMissing = y === null || y === undefined;
    if (xMissing || yMissing) return Number(xMissing) - Number(yMissing);
    if (typeof x === 'string' || typeof y === 'string') {
      return dir * String(x).localeCompare(String(y), locale, { sensitivity: 'base' });
    }
    return dir * (x - y);
  });
}

/**
 * Calls run() every intervalMs while the document is visible. When the tab comes back after the
 * interval has passed, it runs at once; otherwise it waits for the rest. Returns stop().
 */
export function pollWhileVisible(run, intervalMs, {
  doc = document, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now,
} = {}) {
  let timer = null;
  let last = now();
  let stopped = false;
  const schedule = (delay) => {
    clearTimer(timer);
    timer = setTimer(() => {
      last = now();
      run();
      if (!stopped && doc.visibilityState === 'visible') schedule(intervalMs);
    }, delay);
  };
  const onVisibility = () => {
    if (stopped) return;
    if (doc.visibilityState !== 'visible') {
      clearTimer(timer);
      timer = null;
      return;
    }
    const waited = now() - last;
    if (waited >= intervalMs) {
      last = now();
      run();
      schedule(intervalMs);
    } else {
      schedule(intervalMs - waited);
    }
  };
  doc.addEventListener('visibilitychange', onVisibility);
  if (doc.visibilityState === 'visible') schedule(intervalMs);
  return () => {
    stopped = true;
    clearTimer(timer);
    doc.removeEventListener('visibilitychange', onVisibility);
  };
}

/* DOM helpers for the blocks (not used by the unit tests). */

/** The document language of the page. */
export const pageLang = () => document.documentElement.lang || 'de';

/** The block's key | value rows as a trimmed object with lower-case keys; empties the block. */
export function readRows(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [key, value] = [...row.children].map((cell) => cell.textContent.trim());
    if (key) config[key.toLowerCase()] = value || '';
  });
  block.textContent = '';
  return config;
}

/** Creates an element with a class and optional text. */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * order 209: the note under the futures table when volume, open interest and trades come from an
 * imported Eurex report (figures of /api/market/eurex/futures/{product}): its business date; ''
 * for www's figures
 */
export function figuresNote(figures, lang = pageLang()) {
  if (figures?.source !== 'report' || !/^\d{4}-\d{2}-\d{2}$/.test(figures.date || '')) return '';
  const date = new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
    timeZone: 'UTC', day: '2-digit', month: lang === 'de' ? '2-digit' : 'short', year: 'numeric',
  }).format(new Date(`${figures.date}T12:00:00Z`)).replace(/^0(\d) /, '$1 ');
  return `${t('figuresReport', lang, { date })}${figures.testdata ? ' (Testdaten)' : ''}`;
}

/** Writes the answer's meta into the block's source line (creates it on first call). */
export function renderSource(block, meta, lang = pageLang()) {
  let line = block.querySelector(':scope > .data-source');
  if (!line) {
    line = el('p', 'data-source');
    block.append(line);
  }
  line.textContent = sourceLine(meta || {}, lang);
  line.classList.toggle('is-mock', Boolean(meta?.mock));
}

/** Shows or clears a short inline error in the block; the rest of the block stays. */
export function renderError(block, error, lang = pageLang(), hasData = false) {
  let note = block.querySelector(':scope > .data-error');
  if (!error) {
    note?.remove();
    return;
  }
  if (!note) {
    note = el('p', 'data-error');
    note.setAttribute('role', 'status');
    block.prepend(note);
  }
  note.textContent = `${t('error', lang)} ${hasData ? t('retry', lang) : ''}`.trim();
  // eslint-disable-next-line no-console
  console.warn(block.dataset.blockName || 'data block', error.message);
}

const names = {};
/** The name of an index (one snapshot request per page and ISIN); the ISIN when it fails. */
export function indexName(isin) {
  names[isin] ||= fetchApi(`/api/market/index/${encodeURIComponent(isin)}`)
    .then((data) => data.name || isin)
    .catch(() => isin);
  return names[isin];
}

/** A table in a keyboard-scrollable region labelled by its caption. */
export function scrollTable(table, id) {
  const region = el('div', 'data-scroll');
  region.setAttribute('role', 'region');
  region.tabIndex = 0;
  const caption = table.querySelector('caption');
  if (caption) {
    caption.id = id;
    region.setAttribute('aria-labelledby', id);
  }
  region.append(table);
  return region;
}

let uid = 0;
/** A page-unique id with a prefix. */
export const nextId = (prefix) => {
  uid += 1;
  return `${prefix}-${uid}`;
};

/** A value with its trend colour class, arrow and a screen-reader word. */
export function trendSpan(text, change, lang = pageLang()) {
  const dir = trend(change);
  const span = el('span', `trend trend-${dir}`);
  const arrow = el('span', 'trend-arrow', ARROWS[dir]);
  arrow.setAttribute('aria-hidden', 'true');
  const word = el('span', 'visually-hidden', ` (${t(dir, lang)})`);
  span.append(arrow, document.createTextNode(` ${text}`), word);
  return span;
}
