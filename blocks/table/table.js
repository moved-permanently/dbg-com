/**
 * Data table (source richtextTable dataTable, table-styling-1): zebra rows.
 *
 * Authored: one block row per table row, one cell per column, exactly as the source table —
 * an empty first row stays an empty row (the source's hidden-headline row keeps its height),
 * a bold first row is a bold row. Nothing is moved or rebuilt: the authored rows and cells get
 * table semantics through ARIA roles and CSS table layout, so every cell stays editable (EW1).
 * Columns get equal percentage widths (source table-width-0NN) under auto layout.
 * Rows are stamped `table-row-even` / `table-row-odd` for the zebra ground.
 * A `w-<n>-<n>…` variant carries the source's unequal column widths in percent
 * (table-width-020 / -080 → `table (w-20-80)`).
 * A `col-blue-<n>` variant paints column n light blue (source td.dbagRefreshTableCellLightBlue,
 * the monthly-figures tables; added by cluster-article).
 * A row whose cells stack links line by line gets `table-row-links`: 24 px lines, so each link
 * keeps a 24 px target (WCAG 2.5.8).
 * @variants block: (none) — table-styling-1 look; w-<n>-<n>… column widths; col-blue-<n>
 */
import { isLayoutTable } from './layout.js';
import { sharedWidth } from './wide-width.js';
/**
 * true when a cell of the row holds two link paragraphs one after the other (Impressum: the
 * social media links); cells: per cell, for each paragraph, whether it is a link paragraph.
 * A link paragraph is nothing but one link: links in a sentence or under a label are inline
 * targets, which WCAG 2.5.8 allows at any size (company history, media contacts)
 */
export function stacksLinks(cells) {
  return cells.some((ps) => ps.some((isLink, i) => isLink && ps[i - 1]));
}

const isLinkParagraph = (p) => {
  const links = p.querySelectorAll(':scope > a');
  return links.length === 1 && p.textContent.trim() === links[0].textContent.trim();
};

// a voting rights notice's tables (variant wide auto) share one width below 769 px: the narrowest
// the widest of them can take, as www's outer table (wide-width.js, order 194). Each table is
// measured once, when it is first laid out (its section is hidden while it loads), after the
// fonts; the width goes to --table-wide-auto-width on main (table.css).
const WIDE_AUTO = 'main .table.wide.auto';
function shareWidths() {
  const main = document.querySelector('main');
  const tables = [...document.querySelectorAll(WIDE_AUTO)];
  tables.forEach((t) => {
    if (t.dataset.minWidth || !t.getClientRects().length || window.innerWidth >= 769) return;
    const prev = t.style.width;
    t.style.width = 'min-content';
    const w = t.getBoundingClientRect().width;
    t.style.width = prev;
    if (w) t.dataset.minWidth = String(Math.ceil(w));
  });
  const width = `${sharedWidth(tables.map((t) => Number(t.dataset.minWidth || 0)))}px`;
  if (main && main.style.getPropertyValue('--table-wide-auto-width') !== width) {
    main.style.setProperty('--table-wide-auto-width', width);
  }
}
let wideObserver;
function watchWide(block) {
  if (!window.ResizeObserver) return;
  wideObserver = wideObserver || new ResizeObserver((entries) => {
    if (!entries.some((e) => e.contentRect.width && !e.target.dataset.minWidth)) return;
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(shareWidths);
  });
  wideObserver.observe(block);
}

export default function decorate(block) {
  if (block.classList.contains('wide') && block.classList.contains('auto')) watchWide(block);
  const rows = [...block.children];
  // a layout table (label beside text: the company history's timeline) is no data table for
  // assistive technology: no table roles, the look unchanged (layout.js, order 143); group only
  const layout = !document.body.classList.contains('eurex') && isLayoutTable(rows.map((r) => [...r.children].map((cell) => ({
    text: cell.textContent.replace(/\u200b/g, ''), link: !!cell.querySelector('a'), media: !!cell.querySelector('img, picture'),
  }))));
  if (layout) block.classList.add('table-layout'); else block.setAttribute('role', 'table');
  const cols = Math.max(1, ...rows.map((r) => r.children.length));
  block.style.setProperty('--table-cols', cols);
  const wClass = [...block.classList].find((c) => /^w(-\d+)+$/.test(c));
  const widths = wClass ? wClass.split('-').slice(1).map(Number) : [];
  const blueCols = [...block.classList].filter((c) => /^col-blue-\d+$/.test(c))
    .map((c) => Number(c.split('-')[2]) - 1);
  rows.forEach((row, i) => {
    if (!layout) row.setAttribute('role', 'row');
    row.classList.add('table-row', i % 2 ? 'table-row-even' : 'table-row-odd');
    [...row.children].forEach((cell, c) => {
      if (!layout) cell.setAttribute('role', 'cell');
      cell.classList.add('table-cell');
      if (widths[c]) cell.style.width = `${widths[c]}%`;
      if (blueCols.includes(c)) cell.classList.add('table-cell-blue');
    });
    const cells = [...row.children].map((cell) => [...cell.querySelectorAll(':scope > p')].map(isLinkParagraph));
    if (stacksLinks(cells)) row.classList.add('table-row-links');
  });
}
