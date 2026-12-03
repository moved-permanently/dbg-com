/*
 * www news lists under teaser titles (order 166): DB1 Ventures sets two teaser titles side by side
 * ("News from our partners", "DB1 Ventures media releases") and a www news list (.outerList) under
 * each, as grid items of their own. The import kept the titles and lost the lists. Each list goes
 * into its title's card as lines, date above the linked entry as www shows them (not the striped
 * date | entry table of variant dated). Unit tests: test/importer-teaser-lists.test.mjs.
 */

/**
 * which card each list goes to: n title cards followed by n lists, list i under card i
 * @param {number} cards @param {number} lists
 * @returns {number[]|null} null when the counts do not pair up
 */
export function listColumns(cards, lists) {
  if (!Number.isInteger(cards) || cards < 1 || cards !== lists) return null;
  return Array.from({ length: lists }, (_, i) => i);
}

/**
 * a news list's items as dated card lines: the date, then the linked entry
 * @param {{date?: string, title?: string, href?: string}[]|null} items
 * @returns {{text: string, href?: string}[]}
 */
export function datedLines(items) {
  return (items || []).flatMap((it) => {
    const date = String(it?.date ?? '').trim();
    const title = String(it?.title ?? '').trim();
    if (!date || !title) return [];
    return [{ text: date }, { text: title, href: it.href }];
  });
}

export default listColumns;
