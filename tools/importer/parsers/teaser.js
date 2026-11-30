/* eslint-disable */
/* global WebImporter */
/* teaser: www .engagement-outer-container -> image | <h2>title</h2>, the list, bold CTA links */
import { text, image, cta } from './utils.js';

export default function parse(element, { document }) {
  const body = document.createElement('div');
  const h = document.createElement('h2');
  h.textContent = text(element.querySelector('.titleTxt, h2, h3'));
  if (h.textContent) body.append(h);
  element.querySelectorAll('.engagement-content-container ul, .engagement-content-container p').forEach((n) => {
    if (n.closest('.show-on-print') || !text(n)) return;
    const c = document.createElement(n.tagName.toLowerCase());
    if (n.tagName === 'UL') n.querySelectorAll(':scope > li').forEach((li) => { const l = document.createElement('li'); l.textContent = text(li); c.append(l); });
    else c.textContent = text(n);
    body.append(c);
  });
  element.querySelectorAll('.engagement-content-container a.button-target-link[href]').forEach((a) => body.append(cta(a, document)));
  const img = image(element.querySelector('.engagement-media-container img'), document);
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'teaser', cells: [[img || '', body]] }));
}
