/* eslint-disable */
/* global WebImporter */
/* teaser (background): www .teaser-with-background-image (not the job portal) -> background image |
 * <h3>title</h3>, text, bold CTA links */
import { text, image, cta } from './utils.js';

export default function parse(element, { document }) {
  const body = document.createElement('div');
  const h = document.createElement('h3');
  h.textContent = text(element.querySelector('h2, h3'));
  if (h.textContent) body.append(h);
  element.querySelectorAll('.background-teaser-content p').forEach((p) => {
    if (!text(p) || p.closest('.show-on-print')) return;
    const n = document.createElement('p'); n.textContent = text(p); body.append(n);
  });
  element.querySelectorAll('.teaser-external-links a[href]').forEach((a) => body.append(cta(a, document)));
  const img = image(element.querySelector('.background-picture-settings img, img'), document);
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'teaser', variants: ['background'], cells: [[img || '', body]] }));
}
