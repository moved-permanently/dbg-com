/* eslint-disable */
/* global WebImporter */
/*
 * career-search: www .teaser-with-background-image.job-portal-background -> row 1 the visual;
 * row 2 <h3>title</h3>, the text paragraphs, a link to the job search (form action with the input's
 * name as query key, the placeholder as text) and the bold portal CTA.
 */
import { text, image, cta } from './utils.js';

export default function parse(element, { document }) {
  const body = document.createElement('div');
  const h = document.createElement('h3');
  h.textContent = text(element.querySelector('.title-job-portal, h3'));
  if (h.textContent) body.append(h);
  element.querySelectorAll('.background-teaser-content p').forEach((p) => {
    if (!text(p)) return;
    const n = document.createElement('p');
    p.childNodes.forEach((c) => n.append(c.nodeName === 'BR' ? document.createElement('br') : document.createTextNode(c.textContent.replace(/\s+/g, ' '))));
    n.innerHTML = n.innerHTML.trim();
    body.append(n);
  });
  const form = element.querySelector('form[action]');
  if (form) {
    const input = form.querySelector('input[name]');
    const p = document.createElement('p');
    const a = document.createElement('a');
    a.href = `${form.getAttribute('action')}?${input?.getAttribute('name') || 'search'}=`;
    a.textContent = input?.getAttribute('placeholder') || 'Search';
    p.append(a);
    body.append(p);
  }
  element.querySelectorAll('.teaser-external-links a[href]').forEach((a) => body.append(cta(a, document)));
  const img = image(element.querySelector(':scope > img, img'), document);
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'career-search', cells: [[img || ''], [body]] }));
}
