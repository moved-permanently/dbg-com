/* eslint-disable */
/* global WebImporter */
/* further-information: www .furtherInformation-outer-container -> one cell: <h2>title</h2> and a list of its links */
import { text, link, wrapperParts } from './utils.js';

export function furtherBlock(element, document) {
  const cell = document.createElement('div');
  const t = text(element.querySelector('.row-slot-title, h2'));
  if (t) { const h = document.createElement('h2'); h.textContent = t; cell.append(h); }
  const ul = document.createElement('ul');
  element.querySelectorAll('.furtherInformation__list__item a[href]').forEach((a) => {
    const li = document.createElement('li');
    li.append(link(a, document, text(a.querySelector('.link-list-title')) || text(a)));
    ul.append(li);
  });
  cell.append(ul);
  // on explainer and insight articles the box is a band across the page, as the German articles have it
  const variants = document.body.hasAttribute('data-dbg-article') ? ['band'] : [];
  return WebImporter.Blocks.createBlock(document, { name: 'further-information', variants, cells: [[cell]] });
}

export default function parse(element, { document }) {
  // in a www .teaser-content wrapper: its title and loose text go along (AGM 2026: the note under the speeches)
  const { before, after } = wrapperParts(element, document);
  const block = furtherBlock(element, document);
  element.replaceWith(...before, block, ...after);
}
