/*
 * The space under a table (order 131). On www every table is a component of its own and the next
 * text component stands 60 px below it at every width; the group style draws that gap for a table
 * block that default content follows. Only an empty paragraph component after the table adds one
 * empty line (24 + 17 px, 22 + 16 on phones): variant spaced, 101 / 98 px (Kredit-Ratings,
 * Stammdaten). Inside accordion items the tables are not spaced (as on the German pages), except
 * www's tables without a headline row, which keep the variant there as before; outside accordions
 * they follow the rule (Analysten: 60 px to its footnote on www, as any table).
 * An empty component between text and a label keeps one empty line (lineBeforeLabel, order 159).
 * Unit tests: test/importer-table-spacing.test.mjs, test/importer-label-gap.test.mjs.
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

/**
 * true for a www paragraph component of bare markup only: breaks, spaces and plain div / p / span
 * wrappers without attributes (order 159); a component without text that holds a chart, an embed
 * or any element with attributes is content
 * @param {string|null} html the component's inner HTML
 */
export function emptyComponent(html) {
  return /^(\s|&nbsp;|\u00a0|<\/?(div|p|span)>|<br\s*\/?>)*$/i.test(String(html ?? ''));
}

/**
 * true when an empty www paragraph component keeps one empty line (order 159): it stands between
 * a text component and a label (p--heading-2), where www draws the line above the label's margin;
 * after a table the table's variant spaced gives that space
 * @param {{prev?: string, prevTable?: boolean, empty?: boolean, nextLabel?: boolean}|null} c
 */
export function lineBeforeLabel(c) {
  const {
    prev, prevTable, empty, nextLabel,
  } = c || {};
  return !!empty && !!nextLabel && prev === 'content' && !prevTable;
}

export default tableSpaced;
