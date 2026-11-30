/* eslint-disable */
/* global WebImporter */
/* profile: a www .contact-big-teaser -> one row: <h2>name</h2>, <p><strong>role</strong></p>, the facts
 * paragraphs, the CV button as a bold link | <p>portrait</p> */
import { text, image, cta } from './utils.js';

export function profileBlock(el, document) {
  const body = document.createElement('div');
  const name = text(el.querySelector('.contact-big-teaser__title'));
  if (name) { const h = document.createElement('h2'); h.textContent = name; body.append(h); }
  el.querySelectorAll('.contact-big-teaser__text p').forEach((p) => {
    if (!text(p)) return;
    const n = document.createElement('p');
    if (/p--heading/.test(p.className)) { const s = document.createElement('strong'); s.textContent = text(p); n.append(s); } else {
      p.childNodes.forEach((c) => n.append(c.nodeName === 'BR' ? document.createElement('br') : document.createTextNode(c.textContent.replace(/\s+/g, ' '))));
      n.innerHTML = n.innerHTML.trim();
    }
    body.append(n);
  });
  el.querySelectorAll(':scope > .contact-big-teaser--content > a.button-target-link[href]').forEach((a) => body.append(cta(a, document)));
  const img = image(el.querySelector('img.contact-big-picture, img'), document);
  const pic = document.createElement('p');
  if (img) pic.append(img);
  return WebImporter.Blocks.createBlock(document, { name: 'profile', cells: [img ? [body, pic] : [body]] });
}

export default function parse(element, { document }) {
  element.replaceWith(profileBlock(element, document));
}
