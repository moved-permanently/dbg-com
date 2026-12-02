/*
 * the end of a www accordion group (order 127). On www the text after an accordion group stands
 * outside it (Horizontale Dossiers: "Die Rolle des Bankensektors" after the four items). Our
 * accordion block adopts the default content after it in its section, so the importer starts a
 * new section (<hr>) when page text follows the group in the same column; not when another
 * accordion, another block (Horizon 2026's info box: the accordion does not take it in), a
 * heading (the block keeps it out of the panel itself: panelCut, order 119) or nothing follows,
 * and not inside in-page tab panels or accordion items.
 * Unit tests: test/importer-accordion-end.test.mjs.
 */

/**
 * the kind of the first content after the group
 * @param {{text?: string, accordion?: boolean, block?: boolean, heading?: boolean}[]} after
 *   the following elements in page order
 * @returns {'none'|'accordion'|'block'|'heading'|'text'}
 */
export function nextKind(after) {
  const first = (after || []).find((n) => String((n && n.text) || '').trim());
  if (!first) return 'none';
  if (first.accordion) return 'accordion';
  if (first.block) return 'block';
  return first.heading ? 'heading' : 'text';
}

/**
 * true when the importer ends the section after the group
 * @param {{next?: string, panel?: boolean, accordion?: boolean}} where
 */
export function breakAfterAccordion(where) {
  const w = where || {};
  return w.next === 'text' && !w.panel && !w.accordion;
}

export default breakAfterAccordion;
