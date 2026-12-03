/**
 * Wide tables on Eurex pages (body.eurex only; loaded by scripts.js after the sections): a
 * table wider than its box scrolls sideways inside that box (.table-wrapper, styles/eurex.css),
 * as www.eurex.com's .tableWrapper does, and the page never does. While it scrolls, the box is
 * a named region in the tab order, so keyboard users can scroll it with the arrow keys and
 * screen readers announce it; a table that fits gets neither. Re-checked when the box changes
 * size (rotation, a panel or accordion opening).
 * Header cells (order 130, WCAG 1.3.1): a data table (two rows or more) whose first row is bold
 * (www's th, imported as bold) or coloured (head-navy, head-green) gets that row's cells as
 * column headers (role columnheader), so a screen reader names the column of every value; the
 * table block keeps every cell editable, only the role changes.
 */

const MAX_NAME = 64;

/** true when the content is wider than the box (a 1 px rounding is not; a hidden box is not) */
export function needsScroll(scrollWidth, clientWidth) {
  return clientWidth > 0 && scrollWidth - clientWidth > 1;
}

function shorten(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= MAX_NAME) return t;
  const cut = t.slice(0, MAX_NAME + 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > 20 ? cut.slice(0, at) : t.slice(0, MAX_NAME)).replace(/[\s,;:–-]+$/, '')}…`;
}

/** the region's name: the heading above the table, else its first row; then what it is */
export function regionLabel({ heading, firstRow, lang } = {}) {
  const de = /^de\b/i.test(lang || '');
  const what = de ? 'Tabelle, seitlich scrollbar' : 'table, scrolls sideways';
  const name = shorten(heading) || shorten(firstRow);
  if (!name) return de ? 'Tabelle, seitlich scrollbar' : 'Table, scrolls sideways';
  return `${name} – ${what}`;
}

/**
 * the label, numbered when another region of the page already has it (two scrolling tables under
 * one heading: each landmark needs its own name, axe landmark-unique)
 */
export function uniqueLabel(label, taken) {
  if (!taken.includes(label)) return label;
  let n = 2;
  while (taken.includes(`${label} (${n})`)) n += 1;
  return `${label} (${n})`;
}

/** the nearest heading before the table in its section */
function headingBefore(wrapper) {
  const section = wrapper.closest('.section') || wrapper.parentElement;
  // the headings in document order up to the table
  const all = [...section.querySelectorAll('h1, h2, h3, h4, h5, h6, .table-wrapper')];
  const before = all.slice(0, all.indexOf(wrapper)).filter((h) => /^H\d$/.test(h.tagName));
  return before.length ? before[before.length - 1].textContent : '';
}

function update(wrapper) {
  const table = wrapper.querySelector(':scope > .table');
  if (!table) return;
  if (needsScroll(wrapper.scrollWidth, wrapper.clientWidth)) {
    if (wrapper.getAttribute('tabindex') === '0') return;
    wrapper.setAttribute('tabindex', '0');
    wrapper.setAttribute('role', 'region');
    const taken = [...document.querySelectorAll('[role="region"][aria-label]')]
      .filter((r) => r !== wrapper).map((r) => r.getAttribute('aria-label'));
    wrapper.setAttribute('aria-label', uniqueLabel(regionLabel({
      heading: headingBefore(wrapper),
      firstRow: table.firstElementChild?.textContent,
      lang: document.documentElement.lang,
    }), taken));
    wrapper.classList.add('table-scrolls');
  } else if (wrapper.hasAttribute('tabindex')) {
    ['tabindex', 'role', 'aria-label'].forEach((a) => wrapper.removeAttribute(a));
    wrapper.classList.remove('table-scrolls');
  }
}

/** whether a table's first row is its header: coloured, or every non-empty cell bold */
export function isHeaderRow(cells, { tone = false } = {}) {
  const filled = cells.filter((c) => String(c.text || '').trim());
  if (!filled.length) return false;
  return tone || filled.every((c) => c.bold);
}

/**
 * the roles of a header row's cells by their texts: filled cells are column headers, an empty one
 * stays a cell (order 163: an empty column header is announced as nothing, axe empty-table-header)
 */
export function headerRoles(texts) {
  return texts.map((t) => (String(t || '').trim() ? 'columnheader' : 'cell'));
}

/** the whole text of a cell is bold (strong or b around all of it) */
function boldCell(cell) {
  const text = cell.textContent.replace(/\s+/g, '');
  const bold = [...cell.querySelectorAll('strong, b')].map((b) => b.textContent).join('').replace(/\s+/g, '');
  return !!text && bold === text;
}

/** the header row's cells as column headers, where the first row is a header */
function markHeaders(table) {
  const rows = [...table.children].filter((r) => r.getAttribute('role') === 'row');
  if (rows.length < 2) return;
  const cells = [...rows[0].children];
  const tone = table.matches('.head-navy, .head-green');
  const parts = cells.map((c) => ({ text: c.textContent, bold: boldCell(c) }));
  if (!isHeaderRow(parts, { tone })) return;
  const roles = headerRoles(parts.map((p) => p.text));
  cells.forEach((c, i) => { if (roles[i] === 'columnheader') c.setAttribute('role', 'columnheader'); });
}

/**
 * main: the page's main; headers: the Eurex header-cell rule too (Eurex pages). The scrolling
 * part runs on every page (order 133: the group's scrolling tables were not reachable by
 * keyboard either, axe scrollable-region-focusable)
 */
export default function decorateWideTables(main, { headers = true } = {}) {
  if (headers) main.querySelectorAll('.table.block[role="table"]').forEach(markHeaders);
  const wrappers = [...main.querySelectorAll('.table-wrapper')].filter((w) => w.querySelector(':scope > .table'));
  if (!wrappers.length) return;
  // the box (rotation, a panel opening) and the table (fonts arriving) can each change size
  const observer = new ResizeObserver((entries) => entries
    .forEach((e) => update(e.target.closest('.table-wrapper'))));
  wrappers.forEach((w) => {
    update(w);
    observer.observe(w);
    observer.observe(w.querySelector(':scope > .table'));
  });
}
