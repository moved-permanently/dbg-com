/* eslint-disable */
/* global WebImporter */
/*
 * accordion: a www .accordion-navigation-container -> per <details> item a block
 * "accordion (findable)" with the item title, then the item's content as default content and
 * table blocks (the block adopts what follows it in the section). One section for the group.
 */
import { text } from './utils.js';
import { flow } from './default.js';

export const GROUP_END = 'data-dbg-accordion-end';
/** the end-of-group marker accordionNodes leaves */
export const isGroupEnd = (n) => n?.nodeType === 1 && n.hasAttribute(GROUP_END);

/** the accordion blocks and their content for one www accordion group */
export function accordionNodes(element, document) {
  const out = [];
  const title = text(element.querySelector(':scope > .accordion-title-header'));
  if (title) { const h = document.createElement('h2'); h.textContent = title; out.push(h); }
  element.querySelectorAll('details.accordion-details').forEach((d) => {
    const p = document.createElement('p');
    p.textContent = text(d.querySelector('summary'));
    // an item the source shows open stays open; the others are findable while closed
    out.push(WebImporter.Blocks.createBlock(document, { name: 'accordion', variants: [d.hasAttribute('open') ? 'open' : 'findable'], cells: [[p]] }));
    // an accordion inside an item does not end a section
    out.push(...flow(d.querySelector('.accordion-content') || d, document).filter((n) => !isGroupEnd(n)));
  });
  // where the group ends: the import script makes this a section break when page text follows
  // (lib/accordion-end.js, order 127), else drops it
  const end = document.createElement('hr');
  end.setAttribute(GROUP_END, '');
  out.push(end);
  return out;
}

export default function parse(element, { document }) {
  element.replaceWith(...accordionNodes(element, document));
}
