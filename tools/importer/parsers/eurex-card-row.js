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

/**
 * The teaser-grid variants of a row from its items' kinds (highlight = the source's navy
 * .dbx-card--highlight, default = .dbx-card--default, else list, background, small, video):
 * all navy `special blue`, all default `special`, otherwise each navy card by its place
 * (`highlight-2` = the second card is navy; styles/eurex.css)
 */
export function rowVariants(kinds) {
  const variants = [`cols-${Math.min(Math.max(kinds.length, 1), 4)}`];
  if (kinds.length && kinds.every((k) => k === 'highlight')) return [...variants, 'special', 'blue'];
  if (kinds.length && kinds.every((k) => k === 'default')) return [...variants, 'special'];
  kinds.forEach((k, i) => { if (k === 'highlight') variants.push(`highlight-${i + 1}`); });
  return variants;
}

/**
 * The cards with www's decorative shapes (.dbx-card--shape: a diagonal band and squares in the
 * lower right corner) by their place: `shape-2` = the second card; drawn by styles/eurex.css,
 * no images from www
 */
export function shapeVariants(flags) {
  return flags.flatMap((shaped, i) => (shaped ? [`shape-${i + 1}`] : []));
}

/**
 * The picture cards of a row (www's .dbx-card--background: the copy in white on the picture) by
 * their place: `bg-2` = the second card; styles/eurex.css lays the copy over the picture
 */
export function backgroundVariants(kinds) {
  return kinds.flatMap((k, i) => (k === 'background' ? [`bg-${i + 1}`] : []));
}

const kindOf = (it) => {
  if (it.matches('aside')) return 'list';
  const m = [...it.classList].find((c) => /^dbx-card--(highlight|default|background|small|picture|video)$/.test(c));
  return m ? m.replace('dbx-card--', '') : 'other';
};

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
  const kinds = items.map(kindOf);
  const variants = [...rowVariants(kinds), ...backgroundVariants(kinds),
    ...shapeVariants(items.map((it) => it.matches('.dbx-card--shape')))];
  element.replaceWith(block(document, `Teaser-grid (${variants.join(', ')})`, rows));
}
