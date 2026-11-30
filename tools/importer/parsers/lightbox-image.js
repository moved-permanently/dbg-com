/* eslint-disable */
/* global WebImporter */
/* lightbox-image: www .teaser-lightbox (pe09) in an .eurex-document-teaser-container -> one cell with the
 * zoomable image; the container's .detailText follows as default content in the same section. */
import { image, richText } from './utils.js';

export function lightboxBlock(el, document) {
  const img = image(el.querySelector('.lightbox-trigger img, .lightbox-container img, img'), document);
  return WebImporter.Blocks.createBlock(document, { name: 'lightbox-image', cells: [[img || '']] });
}

export default function parse(element, { document }) {
  const block = lightboxBlock(element, document);
  const after = richText(element.querySelector('.detailText'), document);
  element.replaceWith(block, ...after);
}
