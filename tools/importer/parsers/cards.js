/* eslint-disable */
/* global WebImporter */
/*
 * cards: a www magazine collection (.magazine-item tiles) -> one row per tile:
 * image | <p><a>title</a></p> <p>text</p>. A collection title goes before the block as an <h2>
 * (plain "cards"); without one the block is "cards (listing)".
 */
import { text, image, link } from './utils.js';

export default function parse(element, { document }) {
  const rows = [...element.querySelectorAll('.magazine-item')].map((item) => {
    const a = item.closest('a[href]') || item.querySelector('a[href]');
    const body = document.createElement('div');
    const title = text(item.querySelector('.magazine-item-title'));
    const p = document.createElement('p');
    if (a) p.append(link(a, document, title)); else p.textContent = title;
    body.append(p);
    const t = text(item.querySelector('.magazine-item-text'));
    if (t) { const d = document.createElement('p'); d.textContent = t; body.append(d); }
    return [image(item.querySelector('.magazine-item-image img'), document) || '', body];
  });
  const heading = text(element.querySelector('.magazine-collection-title h2'));
  const variants = heading ? [] : ['listing'];
  if (!element.querySelector('.magazine-collection-title')) variants.push('no-title');
  if (![...element.querySelectorAll('.magazine-item-text')].some((t) => text(t))) variants.push('title-only');
  const tile = element.querySelector('.magazine-item')?.closest('.grid-item');
  if (tile && /gridHalfCol(?!-)/.test(tile.className.replace(/gridHalfCol-md/g, ''))) variants.push('half');
  const block = WebImporter.Blocks.createBlock(document, { name: 'cards', variants, cells: rows });
  if (heading) { const h = document.createElement('h2'); h.textContent = heading; element.replaceWith(h, block); } else element.replaceWith(block);
}
