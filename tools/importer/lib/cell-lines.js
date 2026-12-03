/*
 * Empty lines inside www table cells (order 140). www keeps them (More Logins: "...in the Member
 * Section:<br>&nbsp;" and an empty <p class="p--heading-3"><br></p> after the list); the import
 * dropped both, so the cell was two lines short. They stay as empty paragraphs (a no-break space).
 * A cell of only a no-break space keeps its one line too (lineOnlyCell, order 159).
 * Unit tests: test/importer-cell-lines.test.mjs.
 */

/** true for a cell paragraph that shows only an empty line (no text, no picture) */
export function blankLine(p) {
  const { text, media } = p || {};
  return !!p && !media && !String(text || '').replace(/\u00a0/g, ' ').trim();
}

/**
 * true when a paragraph's last line is empty: a break followed by a no-break space; a break at the
 * very end of a paragraph draws no line in a browser (company history, media contacts)
 */
export function endsWithBreak(html) {
  const h = String(html || '');
  return /<br\s*\/?>\s*(&nbsp;|\u00a0)(\s|&nbsp;|\u00a0)*$/i.test(h) && !/^(\s|&nbsp;|\u00a0|<br\s*\/?>)*$/i.test(h);
}

/**
 * true for a table cell that is blank but draws one empty line: only no-break spaces, or one break
 * (order 159: the board CVs' hidden-headline rows, 63 px on www); a really empty cell draws none
 */
export function lineOnlyCell(html) {
  const h = String(html ?? '').replace(/<\/?p\b[^>]*>/gi, '');
  if (/<(img|picture|video|iframe|svg)\b/i.test(h)) return false;
  const breaks = (h.match(/<br\s*\/?>/gi) || []).length;
  const rest = h.replace(/<br\s*\/?>/gi, '');
  if (rest.replace(/&nbsp;|\u00a0|\s/gi, '') !== '') return false;
  const nbsp = /&nbsp;|\u00a0/i.test(rest);
  return (nbsp && breaks === 0) || (!nbsp && breaks === 1);
}

/**
 * true for a table row whose cells are all blank but draw a line (lineOnlyCell): only such a row
 * shows the line on screen; beside a cell with content a blank cell changes nothing (order 159)
 * @param {string[]|null} cells the cells' inner HTML
 */
export function blankRowLine(cells) {
  return Array.isArray(cells) && cells.length > 0 && cells.every(lineOnlyCell);
}

export default blankLine;
