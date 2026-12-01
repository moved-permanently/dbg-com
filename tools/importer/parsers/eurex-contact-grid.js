/* eslint-disable */
/* global WebImporter */
/**
 * www's grid of contact entries (.dbx-search-result in a row of xl-4 / xl-6 columns, often inside
 * rich text: FTSE, Hotlines, T7, F7, Support pages) -> Columns (text, contacts): the entries side
 * by side as on www.eurex.com, three or two per row (contactColumns), stacked on phones
 * (styles/eurex.css). They were loose paragraphs, one under the other.
 */
import { block, txt } from './eurex-utils.js';

/** contacts per row from a www column class: xl-4 three, xl-6 two, xl-3 four, else one */
export function contactColumns(className) {
  const m = /\bdbx-col-xl-(\d+)\b/.exec(String(className || ''));
  const span = m ? Number(m[1]) : 12;
  return span > 0 && span < 12 ? Math.max(1, Math.round(12 / span)) : 1;
}

/** www's two kinds of contact entry: a rich-text box, or a search-result entry (Flex trades) */
const ENTRY = '.dbx-search-result, .teasable-search-result-container';

/** a search-result entry's lines: its label (Contact), name and role, phone, e-mail */
function teasableLines(document, r) {
  const out = [];
  r.querySelectorAll('.search-result-tagline, .search-result-contactIntro, .search-result-communications, a.search-result-email[href]').forEach((x) => {
    const para = document.createElement('p');
    if (x.matches('a')) {
      const a = document.createElement('a');
      a.href = x.getAttribute('href');
      a.textContent = txt(x);
      para.append(a);
    } else {
      x.querySelectorAll('br').forEach((br) => br.replaceWith(document.createElement('br')));
      para.append(...x.childNodes);
    }
    if (txt(para)) out.push(para);
  });
  return out;
}

export default function parse(element, { document }) {
  const cols = [...element.children].filter((c) => c.querySelector(ENTRY));
  // every column a contact column (a row of other columns is left as it was)
  if (!cols.length || cols.length !== element.children.length) return;
  const perRow = contactColumns(cols[0].className);
  // the grid's own heading (Flex trades: "Contacts" in the first column) stays before it
  const heads = cols.flatMap((col) => [...col.querySelectorAll('p[class*="p--heading"], h2, h3')]
    .filter((h) => !h.closest(ENTRY)));
  const cells = cols.map((col) => {
    const cell = document.createElement('div');
    col.querySelectorAll(ENTRY).forEach((r) => {
      if (r.matches('.teasable-search-result-container')) { cell.append(...teasableLines(document, r)); return; }
      const rich = r.querySelector('.dbx-richtext') || r;
      [...rich.children].forEach((n) => { if (txt(n) || n.querySelector('a, img')) cell.append(n); });
    });
    return cell;
  }).filter((c) => c.children.length);
  if (!cells.length) return;
  const rows = [];
  for (let i = 0; i < cells.length; i += perRow) {
    const row = cells.slice(i, i + perRow);
    while (row.length < perRow && cells.length > perRow) row.push('');
    rows.push(row);
  }
  element.replaceWith(...heads, block(document, 'Columns (text, contacts)', rows));
}
