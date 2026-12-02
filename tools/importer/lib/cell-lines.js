/*
 * Empty lines inside www table cells (order 140). www keeps them (More Logins: "...in the Member
 * Section:<br>&nbsp;" and an empty <p class="p--heading-3"><br></p> after the list); the import
 * dropped both, so the cell was two lines short. They stay as empty paragraphs (a no-break space).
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

export default blankLine;
