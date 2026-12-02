/* eslint-disable */
/* global WebImporter */
/* lightbox-image: www .teaser-lightbox (pe09) in an .eurex-document-teaser-container -> one cell with the
 * zoomable image; the container's .detailText follows as default content in the same section. */
import { image } from './utils.js';
// circular on purpose (call time only): the rich text around the lightbox goes through flow()
import { flow, topline, leadNodes } from './default.js';
import { furtherBlock } from './further-information.js';
import { text } from './utils.js';

export function lightboxBlock(el, document) {
  const img = image(el.querySelector('.lightbox-trigger img, .lightbox-container img, img'), document);
  return WebImporter.Blocks.createBlock(document, { name: 'lightbox-image', cells: [[img || '']] });
}

// www's event box (xetra-event-info): its headline and the date / time / place lines (p.icon-text)
function eventBox(box, document) {
  if (!box || !text(box)) return [];
  const cell = document.createElement('div');
  const head = text(box.querySelector('.xetra-event-info__headline, h2, h3, h4'));
  if (head) { const h = document.createElement('h3'); h.textContent = head; cell.append(h); }
  box.querySelectorAll('p').forEach((p) => {
    if (!text(p)) return;
    const line = document.createElement('p'); line.textContent = text(p); cell.append(line);
  });
  return [WebImporter.Blocks.createBlock(document, { name: 'info-box', variants: ['event'], cells: [[cell]] })];
}

export default function parse(element, { document }) {
  // in page order: the date line, the lead text (description row), the zoomable image, the rich text,
  // then the container's further-information box (Strategie)
  const top = element.querySelector(':scope > .topline');
  const before = top && text(top) ? [topline(top, document)] : [];
  const lead = leadNodes(element.querySelector('.row-with-description'), document);
  const block = lightboxBlock(element.querySelector('.teaser-lightbox, .lightbox-container') || element, document);
  // an event (xetra-event: AGM archive) has an info box (date, time, place) beside the image and its
  // text right in the container
  // text right in the container: the box is an info-box (variant event, order 146) beside the
  // picture in a section of its own, the text after it in the next
  const info = eventBox(element.querySelector('.xetra-event-info'), document);
  const after = [...element.querySelectorAll('.row-with-picture .detailText, :scope > .detailText')].flatMap((d) => flow(d, document));
  const further = [...element.querySelectorAll(':scope > .furtherInformation-outer-container')]
    .flatMap((fi) => [document.createElement('hr'), furtherBlock(fi, document)]);
  const split = info.length && after.length ? [document.createElement('hr')] : [];
  element.replaceWith(...before, ...lead, block, ...info, ...split, ...after, ...further);
}
