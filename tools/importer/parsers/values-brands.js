/* eslint-disable */
/* global WebImporter */
/*
 * values-brands: the www half/half band "values" (.icon-collection tiles) and "brands"
 * (.mosaic-icon-grid logos) -> rows: <h2>values title</h2>; per value: icon | <p>name</p><p>text</p>;
 * <p><a>more</a></p>; <h2>brands title</h2>; one row with a list of logo links; <p><a>more</a></p>.
 * Without a brands half (the values alone) the block is "values-brands (plain)".
 * The parser takes the second half (the next sibling) into the block.
 */
import { text, image, link } from './utils.js';

function moreRow(half, document) {
  const a = [...half.querySelectorAll('a[href]')].find((x) => !x.closest('.icon-collection, .mosaic-icon-grid') && text(x));
  if (!a) return null;
  const p = document.createElement('p');
  p.append(link(a, document));
  return [p];
}

export default function parse(element, { document }) {
  const rows = [];
  const title = (half) => { const h = document.createElement('h2'); h.textContent = text(half.querySelector('.row-slot-title')); return h.textContent ? [h] : null; };
  const tiles = (half) => half.querySelectorAll('.icon-collection').forEach((tile) => {
    const body = document.createElement('div');
    const name = document.createElement('p'); name.textContent = text(tile.querySelector('.contentText')); body.append(name);
    const t = text(tile.querySelector('.headerText')); if (t) { const p = document.createElement('p'); p.textContent = t; body.append(p); }
    rows.push([image(tile.querySelector('img'), document) || '', body]);
  });
  const t1 = title(element);
  if (t1) rows.push(t1);
  tiles(element);
  const more1 = moreRow(element, document);
  if (more1) rows.push(more1);
  const second = element.nextElementSibling?.matches('.dbg-half-content-row.second-half') ? element.nextElementSibling : null;
  const variants = [];
  if (second && second.querySelector('.mosaic-icon-grid')) {
    const t2 = title(second);
    if (t2) rows.push(t2);
    const ul = document.createElement('ul');
    second.querySelectorAll('.mosaic-icon-grid a[href]').forEach((a) => {
      const img = a.querySelector('img');
      const li = document.createElement('li');
      const pic = image(img, document);
      if (pic) li.append(pic, ' ');
      li.append(link(a, document, img?.getAttribute('alt') || text(a)));
      ul.append(li);
    });
    rows.push([ul]);
    const more2 = moreRow(second, document);
    if (more2) rows.push(more2);
    second.replaceChildren();
  } else {
    variants.push('plain');
    if (second && second.querySelector('.icon-collection')) {
      const t2 = title(second);
      if (t2) rows.push(t2);
      tiles(second);
      const more2 = moreRow(second, document);
      if (more2) rows.push(more2);
      second.replaceChildren();
    }
  }
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'values-brands', variants, cells: rows }));
}
