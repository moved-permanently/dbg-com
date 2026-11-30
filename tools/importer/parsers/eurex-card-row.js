/* eslint-disable */
/* global WebImporter */
/**
 * A row of dbx cards and link lists (.dbx-row-equalized whose columns hold only cards/link lists)
 * -> teaser-grid (cols-N); all-highlight rows (navy cards) get `special blue`.
 * A single background card (image behind the copy) -> teaser (background).
 */
import { block, cardCells, bgImage, txt, heading, link, p, cta } from './eurex-utils.js';

function listCell(document, aside) {
  const body = document.createElement('div');
  const h = aside.querySelector('h2, h3, .dbx-linklist__heading');
  if (h) body.append(heading(document, 3, txt(h)));
  const ul = document.createElement('ul');
  aside.querySelectorAll('li a').forEach((a) => {
    const li = document.createElement('li');
    li.append(link(document, a.getAttribute('href'), txt(a)));
    ul.append(li);
  });
  body.append(ul);
  return [body];
}

export default function parse(element, { document }) {
  const items = element.matches('.dbx-card') ? [element] : [...element.querySelectorAll('.dbx-card, aside.dbx-linklist')]
    .filter((n) => !n.parentElement.closest('.dbx-card, aside.dbx-linklist'));
  if (!items.length) return;
  if (items.length === 1 && items[0].matches('.dbx-card--background')) {
    const card = items[0];
    const img = card.querySelector('img') || bgImage(document, card);
    const [body] = cardCells(document, card).slice(-1);
    element.replaceWith(block(document, 'Teaser (background)', [[img || '', body]]));
    return;
  }
  const rows = items.map((it) => (it.matches('aside') ? listCell(document, it) : cardCells(document, it)));
  const n = Math.min(Math.max(items.length, 1), 4);
  const variants = [`cols-${n}`];
  const cards = items.filter((it) => it.matches('.dbx-card'));
  if (cards.length === items.length && cards.every((c) => c.matches('.dbx-card--highlight'))) variants.push('special', 'blue');
  else if (cards.length === items.length && cards.every((c) => c.matches('.dbx-card--default'))) variants.push('special');
  element.replaceWith(block(document, `Teaser-grid (${variants.join(', ')})`, rows));
}
