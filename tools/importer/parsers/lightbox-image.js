/* eslint-disable */
/* global WebImporter */
/* lightbox-image: www .teaser-lightbox (pe09) in an .eurex-document-teaser-container -> one cell with the
 * zoomable image; the container's .detailText follows as default content in the same section. */
import { image } from './utils.js';
// circular on purpose (call time only): the rich text around the lightbox goes through flow()
import { flow, topline, leadNodes } from './default.js';
import { furtherBlock } from './further-information.js';
import { text } from './utils.js';
import { pictureVariants } from '../lib/lightbox-size.js';
import { captionLines } from '../lib/picture-caption.js';

// the caption and copyright lines www writes under the picture (lib/picture-caption.js, order 166)
function caption(el, document) {
  const block = (el.closest('.teaser-lightbox') || el).querySelector('.pictureCaption-block');
  const parts = [];
  block?.querySelectorAll('.pictureCaption').forEach((pc) => {
    const ps = [...pc.querySelectorAll('p')];
    (ps.length ? ps : [pc]).forEach((p) => p.innerHTML.split(/<br\s*\/?>/i).forEach((h) => {
      const t = document.createElement('div'); t.innerHTML = h; parts.push(t.textContent);
    }));
  });
  return captionLines(parts).map((line) => { const p = document.createElement('p'); p.textContent = line; return p; });
}

export function lightboxBlock(el, document) {
  const src = el.querySelector('.lightbox-trigger img, .lightbox-container img, img');
  const img = image(src, document);
  // a picture www floats beside the text at 346 px is small (lib/lightbox-size.js, order 166)
  const url = [src?.getAttribute('data-src'), src?.getAttribute('src')].find((u) => u && !u.startsWith('data:')) || '';
  const variants = pictureVariants({
    floatLeft: el.matches('.float--left') || !!el.closest('.float--left'),
    rendition: (/\/resource\/image\/\d+\/([^/]+\/\d+\/\d+)\//.exec(url) || [])[1] || null,
  });
  const lines = caption(el, document);
  let cell = img || '';
  if (lines.length) { cell = document.createElement('div'); if (img) cell.append(img); cell.append(...lines); }
  return WebImporter.Blocks.createBlock(document, { name: 'lightbox-image', variants, cells: [[cell]] });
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
  const box = element.querySelector('.teaser-lightbox, .lightbox-container') || element;
  const texts = [...element.querySelectorAll('.row-with-picture .detailText, :scope > .detailText')];
  // a picture inside the text stays in its place there (the text flow takes it, order 166: market
  // data had it twice), as rowPicture keeps a picture in the text (lib/row-picture.js)
  const block = texts.some((d) => d.contains(box)) ? null : lightboxBlock(box, document);
  // an event (xetra-event: AGM archive) has an info box (date, time, place) beside the image and its
  // text right in the container
  // text right in the container: the box is an info-box (variant event, order 146) beside the
  // picture in a section of its own, the text after it in the next
  const info = eventBox(element.querySelector('.xetra-event-info'), document);
  const after = texts.flatMap((d) => flow(d, document));
  const further = [...element.querySelectorAll(':scope > .furtherInformation-outer-container')]
    .flatMap((fi) => [document.createElement('hr'), furtherBlock(fi, document)]);
  const split = info.length && after.length ? [document.createElement('hr')] : [];
  element.replaceWith(...before, ...lead, ...(block ? [block] : []), ...info, ...split, ...after, ...further);
}
