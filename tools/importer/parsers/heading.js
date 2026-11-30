/* eslint-disable */
/* a www row title (h2.row-slot-title, .magazine-collection-title h2) no block took along -> <h2> */
import { text } from './utils.js';

export default function parse(element, { document }) {
  // the brand band (logos) at the foot of the page is footer chrome, not page content
  if (element.closest('.dbg-half-content-row, .row-one-slot, .row-two-slots')?.querySelector('.mosaic-icon-grid')) { element.remove(); return; }
  const h = document.createElement('h2');
  h.textContent = text(element);
  element.replaceWith(...(h.textContent ? [h] : []));
}
