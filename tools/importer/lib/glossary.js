/*
 * The www glossary search list (Börsenlexikon / Glossary).
 * Unit tests: test/importer-glossary.test.mjs.
 *
 * www renders 20 terms per page of its search list ("589 results"); the import fetches every
 * page (onLoad) and the glossary parser writes one block row per term, as the German page has it.
 */

/** the number of result pages from the list's count line ("589 results", "1.234 Ergebnisse") */
export function resultPages(countText, perPage) {
  const n = Number((String(countText || '').match(/\d[\d.,]*/) || ['0'])[0].replace(/[.,]/g, ''));
  return n > 0 ? Math.ceil(n / perPage) : 1;
}

/** all pages' hits ({ href, title, text }) in order, each term once (by its link) */
export function mergeHits(pages) {
  const seen = new Set();
  return pages.flat().filter((h) => {
    if (!h || !h.href || seen.has(h.href)) return false;
    seen.add(h.href);
    return true;
  });
}
