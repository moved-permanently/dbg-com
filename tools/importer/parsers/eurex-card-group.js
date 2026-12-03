/* eslint-disable */
/* global WebImporter */
/** section.dbx-card-group (picture cards) -> teaser-grid (cols-2): image | heading + text + link */
import {
  block, cardCells, cardGroupColumns, cardGroupHeading, heading,
} from './eurex-utils.js';

/** the group's own heading element (in its header), or null */
const headOf = (group) => group.querySelector(':scope > .dbx-card-group__header .dbx-card-group__heading')
  || group.querySelector('.dbx-card-group__heading');
const titleOf = (group) => { const h = headOf(group); return h ? cardGroupHeading(h.textContent, h.tagName) : null; };

export default function parse(element, { document }) {
  // a row whose columns each hold a one-card group (TRF Focus Day): one teaser row for the whole
  // dbx row, built by its first group; the other groups go with it (order 160)
  const col = element.parentElement;
  const row = col && col.parentElement && col.parentElement.matches('.dbx-row') ? col.parentElement : null;
  if (row) {
    const groups = [...row.children].map((c) => c.querySelector(':scope > section.dbx-card-group'));
    const n = groups.every(Boolean)
      ? cardGroupColumns(groups.map((g) => g.querySelectorAll('.dbx-card').length), groups.map((g) => !!titleOf(g)))
      : 0;
    if (n && groups[0] === element) {
      const rowCards = groups.map((g) => g.querySelector('.dbx-card'));
      groups.slice(1).forEach((g) => g.remove());
      element.replaceWith(block(document, `Teaser-grid (cols-${n})`, rowCards.map((c) => cardCells(document, c))));
      return;
    }
  }
  // the group's heading (www: h2 "Stream 1: Markets & Regulation" above its cards) before the row
  const title = titleOf(element);
  const cards = [...element.querySelectorAll('.dbx-card')];
  const rows = cards.map((c) => cardCells(document, c));
  const n = Math.min(Math.max(cards.length, 1), 4);
  const out = block(document, `Teaser-grid (cols-${n})`, rows);
  if (title) element.replaceWith(heading(document, title.level, title.text), out);
  else element.replaceWith(out);
}
