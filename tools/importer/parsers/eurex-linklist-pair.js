/* eslint-disable */
/* global WebImporter */
/**
 * A dbx row of two link lists side by side (xl-6 each: Margin calculators' Further information |
 * Related topics, TRF) -> their own section, style side-by-side: the two further-information
 * boxes half and half from 900 px, stacked below, as on www.eurex.com. They were stacked.
 */
import { block, frag, hr, linkList } from './eurex-utils.js';

export default function parse(element, { document }) {
  const asides = [...element.children].map((c) => c.querySelector(':scope > aside.dbx-linklist')).filter(Boolean);
  if (asides.length !== 2) return;
  const meta = block(document, 'Section Metadata', [['style', 'side-by-side']]);
  element.replaceWith(frag(document, [hr(document), ...asides.map((a) => linkList(document, a)), meta, hr(document)]));
}
