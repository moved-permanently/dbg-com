/*
 * The space under a table (order 131). On www every table is a component of its own and the next
 * text component stands 60 px below it at every width; the group style draws that gap for a table
 * block that default content follows. Only an empty paragraph component after the table adds one
 * empty line (24 + 17 px, 22 + 16 on phones): variant spaced, 101 / 98 px (Kredit-Ratings,
 * Stammdaten). Inside accordion items the tables are not spaced (as on the German pages), except
 * www's tables without a headline row, which keep the variant there as before; outside accordions
 * they follow the rule (Analysten: 60 px to its footnote on www, as any table).
 * Unit tests: test/importer-table-spacing.test.mjs.
 */

/**
 * what a www component holds
 * @param {{text?: string, media?: boolean}|null} c
 * @returns {'none'|'empty'|'content'}
 */
export function componentKind(c) {
  if (!c) return 'none';
  return !String(c.text || '').replace(/\u00a0/g, ' ').trim() && !c.media ? 'empty' : 'content';
}

/**
 * true when the table block gets variant spaced
 * @param {{next?: string, inAccordion?: boolean, hideHeadline?: boolean}} t
 */
export function tableSpaced(t) {
  const { next, inAccordion, hideHeadline } = t || {};
  if (inAccordion) return !!hideHeadline;
  return next === 'empty';
}

export default tableSpaced;
