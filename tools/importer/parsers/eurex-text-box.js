/* eslint-disable */
/* global WebImporter */
/**
 * A dbx row of rich text (with the page h1, 8 of 12 columns) and a box (link list or card,
 * 4 of 12): its own section with Section Metadata `style | side-by-side`, so the text and the box
 * sit next to each other as on www.eurex.com (styles/styles.css, stacked below 900px).
 * The text stays default content (its accordions become the accordion block); the box becomes
 * further-information (link list) or a one-card teaser-grid (card, same mapping as eurex-card-row).
 */
import { block, frag, hr, linkList } from './eurex-utils.js';
import cardRowParser from './eurex-card-row.js';
import { accordions } from './eurex-misc.js';

export default function parse(element, { document, url, params }) {
  const cols = [...element.children];
  const textCol = cols.find((c) => c.querySelector('.dbx-richtext h1'));
  const boxCol = cols.find((c) => c !== textCol && c.querySelector('aside.dbx-linklist, .dbx-card'));
  if (!textCol || !boxCol) return;
  let box;
  const aside = boxCol.querySelector('aside.dbx-linklist');
  if (aside) {
    box = linkList(document, aside);
  } else {
    const holder = document.createElement('div');
    const tmp = document.createElement('div');
    [...boxCol.querySelectorAll('.dbx-card')]
      .filter((c) => !c.parentElement.closest('.dbx-card'))
      .forEach((c) => tmp.append(c));
    holder.append(tmp);
    cardRowParser(tmp, { document, url, params });
    box = holder;
  }
  // the text's own accordions (MSCI: Entwickelte / Aufstrebende Märkte): the import skips a block
  // inside another block's row, so they would stay plain headings and text
  [...textCol.querySelectorAll('.dbx-accordion')]
    .filter((acc) => !acc.parentElement.closest('.dbx-accordion'))
    .forEach((acc) => accordions(acc, { document }));
  const meta = block(document, 'Section Metadata', [['style', 'side-by-side']]);
  element.replaceWith(frag(document, [hr(document), textCol, box, meta, hr(document)]));
}
