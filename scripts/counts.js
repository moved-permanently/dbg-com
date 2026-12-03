/**
 * Counts with the page language's thousands separator (order 168b): 2,603 in English, 2.603 in
 * German. One function for the Import Center (monitor and the Worker's run titles, English) and the
 * vendor-list and suspension-list blocks (the page's language); anything not German is written the
 * English way. A value that is no number is 0. Unit tests: test/counts.test.mjs.
 */
const FORMATS = {
  de: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }),
};

/**
 * @param {number|string|null} n
 * @param {string} [lang] the page language ('de', 'de-DE', 'en', …)
 * @returns {string}
 */
export function countText(n, lang = 'en') {
  const value = Number(n);
  const format = /^de\b/i.test(String(lang || '')) ? FORMATS.de : FORMATS.en;
  return format.format(Number.isFinite(value) ? value : 0);
}

export default countText;
