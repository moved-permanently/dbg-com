/* eslint-disable */
/* global WebImporter */
/*
 * tabs (panels): www pe14 in-page tabs -> the strip (one row per tab: the active one bold, the others
 * plain), then one section per panel: its news list (block news-list) and bold links, or its text.
 * The parser emits <hr> between the strip and the panels (each panel is a section of its own).
 */
import { text } from './utils.js';
import { listBlock, ctas } from './news-list.js';
import { flow } from './default.js';

export default function parse(element, { document }) {
  const rows = [...element.querySelectorAll('.tabs-inner-container > button.tab-link, .tabs-inner-container > .tab-link')].map((b) => {
    const p = document.createElement('p');
    if (b.classList.contains('active')) { const s = document.createElement('strong'); s.textContent = text(b); p.append(s); } else p.textContent = text(b);
    return [p];
  });
  const out = [WebImporter.Blocks.createBlock(document, { name: 'tabs', variants: ['panels'], cells: rows })];
  element.querySelectorAll(':scope > .content-container').forEach((panel) => {
    out.push(document.createElement('hr'));
    const lists = [...panel.querySelectorAll('.outerList')];
    if (lists.length) lists.forEach((l) => out.push(listBlock(l, document)));
    else out.push(...flow(panel, document));
    out.push(...ctas(panel, document));
  });
  element.replaceWith(...out);
}
