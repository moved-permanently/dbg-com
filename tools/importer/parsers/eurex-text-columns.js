/* eslint-disable */
/* global WebImporter */
/**
 * A dbx row of two half columns that each hold only rich text (Repo's Segments | Products,
 * Sustainability's EEX Group | Xetra lines under their cards) -> Columns (text): the two texts
 * side by side as on www.eurex.com, stacked on phones (styles/eurex.css). Rows with contact
 * entries (.dbx-search-result), cards, tables, tabs, accordions, link lists, charts or pictures
 * are left to their own parsers.
 */
import { block } from './eurex-utils.js';

export default function parse(element, { document }) {
  const cols = [...element.children];
  if (cols.length !== 2 || !cols.every((c) => c.querySelector('.dbx-richtext'))) return;
  const cells = cols.map((c) => {
    const cell = document.createElement('div');
    c.querySelectorAll('.dbx-richtext').forEach((r) => cell.append(...r.childNodes));
    return cell;
  });
  element.replaceWith(block(document, 'Columns (text)', [cells]));
}
