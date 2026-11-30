/* eslint-disable */
/* global WebImporter */
/** .breadcrumb (breadcrumb-brick list) -> breadcrumb: one cell with a list, home first, current page last */
import { block, link, txt } from './eurex-utils.js';

export default function parse(element, { document }) {
  const ul = document.createElement('ul');
  element.querySelectorAll('li').forEach((li) => {
    if (li.classList.contains('hidden') || txt(li) === '...') return;
    const a = li.querySelector('a');
    const item = document.createElement('li');
    if (a) item.append(link(document, a.getAttribute('href'), txt(a)));
    else item.textContent = txt(li);
    if (txt(item)) ul.append(item);
  });
  element.replaceWith(block(document, 'Breadcrumb', [[ul]]));
}
