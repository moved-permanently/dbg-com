/**
 * instrument-compare, the pure part (order 85.3): two instruments from /api/instruments/search
 * side by side. Fields in a fixed order, values formatted in the page language, each row same or
 * different. Shared by both renderers (React by default, variant `plain` with the DOM).
 * Unit tests: test/instrument-compare.test.mjs.
 */

const DASH = '–';

// field order and labels: German first (the default page language), then English
const FIELDS = [
  ['name', 'Name', 'Name'],
  ['isin', 'ISIN', 'ISIN'],
  ['wkn', 'WKN', 'WKN'],
  ['symbol', 'Kürzel', 'Symbol'],
  ['type', 'Typ', 'Type'],
  ['underlying', 'Basiswert', 'Underlying'],
  ['issuer', 'Emittent', 'Issuer'],
  ['venue', 'Handelsplatz', 'Venue'],
  ['segment', 'Segment', 'Segment'],
  ['currency', 'Währung', 'Currency'],
  ['maturity', 'Fälligkeit', 'Maturity'],
  ['strike', 'Basispreis', 'Strike'],
  ['testData', 'Testdaten', 'Test data'],
];

const LABELS = {
  de: {
    search: 'Name, ISIN oder WKN suchen',
    find: 'Suchen',
    left: 'Instrument A',
    right: 'Instrument B',
    field: 'Feld',
    caption: 'Vergleich der Stammdaten',
    hits: 'Treffer',
    none: 'Keine Treffer',
    loading: 'Wird geladen …',
    error: 'Die Instrumentensuche antwortet gerade nicht.',
    onlyDiff: 'Nur Unterschiede zeigen',
    differ: '{n} von {total} Feldern unterschiedlich',
    choose: 'Bitte zwei Instrumente wählen.',
    yes: 'ja',
    no: 'nein',
  },
  en: {
    search: 'Search name, ISIN or WKN',
    find: 'Search',
    left: 'Instrument A',
    right: 'Instrument B',
    field: 'Field',
    caption: 'Master data compared',
    hits: 'Results',
    none: 'No results',
    loading: 'Loading …',
    error: 'The instrument search is not answering right now.',
    onlyDiff: 'Show differences only',
    differ: '{n} of {total} fields differ',
    choose: 'Please choose two instruments.',
    yes: 'yes',
    no: 'no',
  },
};

const isEnglish = (lang) => /^en\b/i.test(String(lang || ''));

/** The block's texts in the page language (German unless the page is English). */
export function compareLabels(lang) {
  return isEnglish(lang) ? LABELS.en : LABELS.de;
}

function formatValue(key, value, lang) {
  if (value === null || value === undefined || value === '') return DASH;
  const locale = isEnglish(lang) ? 'en-GB' : 'de-DE';
  if (key === 'testData') return value ? compareLabels(lang).yes : compareLabels(lang).no;
  if (key === 'strike' && typeof value === 'number') {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(value);
  }
  if (key === 'maturity' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T12:00:00Z`);
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
  }
  return String(value);
}

/**
 * The comparison table: [{ key, label, a, b, same }] for instruments a and b (either may be null).
 */
export function compareRows(a, b, lang) {
  const english = isEnglish(lang);
  return FIELDS.map(([key, de, en]) => {
    const va = a ? formatValue(key, a[key], lang) : DASH;
    const vb = b ? formatValue(key, b[key], lang) : DASH;
    return {
      key, label: english ? en : de, a: va, b: vb, same: Boolean(a && b) && va === vb,
    };
  });
}

/** The preset instruments from the block rows: `left | ISIN` and `right | ISIN`. */
export function configFromRows(rows) {
  const config = { left: '', right: '' };
  (rows || []).forEach(([key, value]) => {
    const k = String(key || '').trim().toLowerCase();
    if (k in config) config[k] = String(value || '').trim();
  });
  return config;
}

/** The hit for a query: exact ISIN or WKN, else the first real instrument, else the first. */
export function pickBest(items, query) {
  const list = Array.isArray(items) ? items : [];
  const q = String(query || '').trim().toUpperCase();
  const exact = (i) => [i.isin, i.wkn].some((v) => q && String(v).toUpperCase() === q);
  return list.find(exact)
    || list.find((i) => !i.testData)
    || list[0]
    || null;
}

export default compareRows;
