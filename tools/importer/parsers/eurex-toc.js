/* eslint-disable */
/* global WebImporter */
/**
 * www's "Overview of content" box (div.dbx-linklist.tableOfContents: the parts of an article
 * that www serves one at a time, ?frag=…) -> Further-information (contents): its heading and
 * the list of parts, the part on this page as plain text (no link), the others as links;
 * styles/eurex.css draws the grey box, the parts in two columns from 769 px and this page's
 * part in green, as on www (Connectivity, Management Boards, Compliance, ...).
 */
import { block, heading, link, txt } from './eurex-utils.js';

export default function parse(element, { document }) {
  const cell = document.createElement('div');
  const h = element.querySelector('h2, h3, .dbx-heading');
  cell.append(heading(document, 2, txt(h) || 'Overview of content'));
  const ul = document.createElement('ul');
  element.querySelectorAll('li').forEach((item) => {
    const a = item.querySelector('a[href]');
    const text = txt(a || item);
    if (!text) return;
    const li = document.createElement('li');
    li.append(a ? link(document, a.getAttribute('href'), text) : text);
    ul.append(li);
  });
  if (!ul.children.length) return;
  cell.append(ul);
  element.replaceWith(block(document, 'Further-information (contents)', [[cell]]));
}
