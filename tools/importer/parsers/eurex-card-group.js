/* eslint-disable */
/* global WebImporter */
/** section.dbx-card-group (picture cards) -> teaser-grid (cols-2): image | heading + text + link */
import { block, cardCells } from './eurex-utils.js';

export default function parse(element, { document }) {
  const cards = [...element.querySelectorAll('.dbx-card')];
  const rows = cards.map((c) => cardCells(document, c));
  const n = Math.min(Math.max(cards.length, 1), 4);
  element.replaceWith(block(document, `Teaser-grid (cols-${n})`, rows));
}
