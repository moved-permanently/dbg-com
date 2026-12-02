/* eslint-disable */
/* global WebImporter */
/**
 * A dbx row of two half columns that each hold an accordion (F7 MiFID FAQ: General MiFID II, the
 * throttling solution) -> a section of its own, style accordion-columns: the accordion items two
 * side by side from 900 px, stacked below, as on www.eurex.com. They were one column.
 */
import { accordion, block, frag, hr, isAccordionPair } from './eurex-utils.js';

export default function parse(element, { document }) {
  const cols = [...element.children];
  if (!isAccordionPair(cols.map((c) => ({ cls: c.className, accordion: !!c.querySelector('.dbx-accordion') })))) {
    // not a pair: this row's claim hides its accordions from the accordion parser, so convert
    // them here as it would (one accordion block per item)
    [...element.querySelectorAll('.dbx-accordion')].filter((a) => !a.parentElement.closest('.dbx-accordion'))
      .forEach((a) => a.replaceWith(frag(document, accordion(document, a))));
    return;
  }
  const items = cols.flatMap((c) => [...c.querySelectorAll('.dbx-accordion')]
    .filter((a) => !a.parentElement.closest('.dbx-accordion'))
    .flatMap((a) => accordion(document, a)));
  const meta = block(document, 'Section Metadata', [['style', 'accordion-columns']]);
  element.replaceWith(frag(document, [hr(document), ...items, meta, hr(document)]));
}
