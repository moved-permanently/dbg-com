/* eslint-disable */
/* global WebImporter */
/* lightbox-image: www .teaser-lightbox (pe09) in an .eurex-document-teaser-container -> one cell with the
 * zoomable image; the container's .detailText follows as default content in the same section. */
import { image } from './utils.js';
// circular on purpose (call time only): the rich text around the lightbox goes through flow()
import { flow, topline } from './default.js';
import { furtherBlock } from './further-information.js';
import { text } from './utils.js';

export function lightboxBlock(el, document) {
  const img = image(el.querySelector('.lightbox-trigger img, .lightbox-container img, img'), document);
  return WebImporter.Blocks.createBlock(document, { name: 'lightbox-image', cells: [[img || '']] });
}

export default function parse(element, { document }) {
  // in page order: the date line, the lead text (description row), the zoomable image, the rich text,
  // then the container's further-information box (Strategie)
  const top = element.querySelector(':scope > .topline');
  const before = top && text(top) ? [topline(top, document)] : [];
  const lead = flow(element.querySelector('.row-with-description'), document, { headings: false });
  const block = lightboxBlock(element.querySelector('.teaser-lightbox, .lightbox-container') || element, document);
  const after = flow(element.querySelector('.row-with-picture .detailText'), document);
  const further = [...element.querySelectorAll(':scope > .furtherInformation-outer-container')]
    .flatMap((fi) => [document.createElement('hr'), furtherBlock(fi, document)]);
  element.replaceWith(...before, ...lead, block, ...after, ...further);
}
