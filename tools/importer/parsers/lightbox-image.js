/* eslint-disable */
/* global WebImporter */
/* lightbox-image: www .teaser-lightbox (pe09) in an .eurex-document-teaser-container -> one cell with the
 * zoomable image; the container's .detailText follows as default content in the same section. */
import { image } from './utils.js';
// circular on purpose (call time only): the rich text around the lightbox goes through flow()
import { flow } from './default.js';

export function lightboxBlock(el, document) {
  const img = image(el.querySelector('.lightbox-trigger img, .lightbox-container img, img'), document);
  return WebImporter.Blocks.createBlock(document, { name: 'lightbox-image', cells: [[img || '']] });
}

export default function parse(element, { document }) {
  // in page order: the lead text (description row), the zoomable image, then the rich text
  const lead = flow(element.querySelector('.row-with-description'), document, { headings: false });
  const block = lightboxBlock(element.querySelector('.teaser-lightbox, .lightbox-container') || element, document);
  const after = flow(element.querySelector('.row-with-picture .detailText'), document);
  element.replaceWith(...lead, block, ...after);
}
