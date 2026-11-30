/* eslint-disable */
/* global WebImporter */
/* news-slider: www .dbg-slider-container of news hits -> row 1 the <h2> title, then one row per item:
 * <h3><a>title</a></h3> <p>date</p> */
import { text } from './utils.js';

export default function parse(element, { document }) {
  const rows = [];
  const title = text(element.querySelector('h2'));
  if (title) { const h = document.createElement('h2'); h.textContent = title; rows.push([h]); }
  element.querySelectorAll('.slider-item-container').forEach((item) => {
    const cell = document.createElement('div');
    const h = document.createElement('h3');
    const href = item.querySelector('a[href]')?.getAttribute('href');
    const t = text(item.querySelector('.search-hit-title'));
    if (href) { const a = document.createElement('a'); a.href = href; a.textContent = t; h.append(a); } else h.textContent = t;
    cell.append(h);
    const date = text(item.querySelector('.search-hit-teaser-date'));
    if (date) { const p = document.createElement('p'); p.textContent = date; cell.append(p); }
    rows.push([cell]);
  });
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'news-slider', cells: rows }));
}
