/**
 * Sectioned host print reports (order 209): text files printed for paper, columns aligned with
 * spaces, read by configuration, so another report with other titles and columns reuses this:
 *
 *   {
 *     title: /^Report title (\d+)$/,              // line 1 (trimmed), its match kept as `title`
 *     header: [{ key, re }],                      // lines before the first section, each match
 *                                                 // kept under its key; a missing one is refused
 *     marker: /Testdaten/,                        // a line before the first section that marks
 *                                                 // the file (kept as `marked`), optional
 *     sections: [{
 *       key, title: 'Section title',              // the section's title line (trimmed, spaces
 *                                                 // collapsed); every section must be there
 *       columns: [{ key, type }],                 // label | int | price (4 decimals) |
 *                                                 // ratio (2 decimals) | date (YYYYMMDD)
 *       skip: true,                               // read past, nothing kept (no columns)
 *     }],
 *   }
 *
 * The lines: CR, CRLF and LF may all be in one file; trailing spaces are trimmed; a tab is
 * refused (it would move the columns). In a section, everything before its first dashed line is
 * its column header; after it, a line of dashes is skipped, a line without a number after its
 * label is text ("SUM OF OPTIONS PRODUCTS") and skipped, and every other line is a row: its first
 * token is the label (a product, a group, a total like *SMO*), the others are placed in their
 * columns by position, so a blank cell stays blank (null): by the dashed line's segments when
 * there is one per column, else by the right edges of the section's rows that have every cell. A
 * cell that is not what its column holds is refused with its line. Errors are thrown as Error with
 * the message the connector shows; nothing is kept from a refused file.
 * Tests: test/print-report.test.mjs.
 */

/** the lines of a report: [{ n, text }], trailing spaces trimmed; a tab refused */
export function reportLines(text) {
  return String(text ?? '').split(/\r\n|\r|\n/).map((raw, i) => {
    if (raw.includes('\t')) throw new Error(`line ${i + 1}: a tab (the columns are aligned with spaces)`);
    return { n: i + 1, text: raw.replace(/ +$/, '') };
  });
}

const squash = (s) => s.trim().replace(/\s+/g, ' ');
const isDashes = (s) => /^[\s-]*-{3,}[\s-]*$/.test(s);

const tokensOf = (text) => [...text.matchAll(/\S+/g)].map((m) => ({ t: m[0], start: m.index, end: m.index + m[0].length - 1 }));
const segmentsOf = (text) => [...text.matchAll(/-+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length - 1 }));

const NUMBERISH = /^-?\d+(\.\d+)?$/;
const TYPES = {
  int: { re: /^-?\d+$/, value: Number, what: 'a whole number' },
  price: { re: /^-?\d+\.\d{4}$/, value: Number, what: 'a price with four decimals' },
  ratio: { re: /^\d+\.\d{2}$/, value: Number, what: 'a ratio with two decimals' },
  date: {
    re: /^\d{8}$/,
    value: (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`,
    ok: (s) => {
      const [y, m, d] = [s.slice(0, 4), s.slice(4, 6), s.slice(6, 8)].map(Number);
      const t = new Date(Date.UTC(y, m - 1, d));
      return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
    },
    what: 'a date YYYYMMDD',
  },
};

/** the overlap of a token with a column's extent (negative: the distance) */
const overlap = (tok, col) => Math.min(tok.end, col.end) - Math.max(tok.start, col.start);

/** the cells of one row: tokens placed in the columns (extents), or null when they do not fit */
function place(tokens, extents) {
  const cells = new Array(extents.length).fill(null);
  for (let i = 0; i < tokens.length; i += 1) {
    let best = 0;
    for (let c = 1; c < extents.length; c += 1) {
      if (overlap(tokens[i], extents[c]) > overlap(tokens[i], extents[best])) best = c;
    }
    if (cells[best] !== null) return null;
    cells[best] = tokens[i].t;
  }
  return cells;
}

/** a section's rows: [{ label key: …, column keys: values, line }] */
function readSection(section, lines) {
  const cols = section.columns;
  const dash = lines.findIndex((l) => isDashes(l.text));
  if (dash < 0) throw new Error(`section "${section.title}": no dashed line under its column header`);
  const body = lines.slice(dash + 1).filter((l) => l.text.trim() && !isDashes(l.text));
  const rows = body.map((l) => ({ l, tokens: tokensOf(l.text) }))
    // text without a number after its label: a caption such as "SUM OF OPTIONS PRODUCTS"
    .filter((r) => r.tokens.slice(1).some((x) => NUMBERISH.test(x.t)));
  const segments = segmentsOf(lines[dash].text);
  let extents = segments.length === cols.length ? segments : null;
  if (!extents) {
    const full = rows.filter((r) => r.tokens.length === cols.length);
    if (full.length) {
      extents = cols.map((c, i) => ({
        start: Math.min(...full.map((r) => r.tokens[i].start)),
        end: Math.max(...full.map((r) => r.tokens[i].end)),
      }));
    }
  }
  return rows.map(({ l, tokens }) => {
    let cells = tokens.length === cols.length ? tokens.map((x) => x.t) : null;
    if (!cells && extents && tokens.length < cols.length) cells = place(tokens, extents);
    if (!cells) throw new Error(`section "${section.title}", line ${l.n}: ${tokens.length} cells do not fit the ${cols.length} columns`);
    const row = { line: l.n };
    cols.forEach((c, i) => {
      const v = cells[i];
      if (c.type === 'label') {
        if (v === null) throw new Error(`section "${section.title}", line ${l.n}: no ${c.key}`);
        row[c.key] = v;
        return;
      }
      if (v === null) {
        row[c.key] = null;
        return;
      }
      const type = TYPES[c.type];
      if (!type.re.test(v) || (type.ok && !type.ok(v))) {
        throw new Error(`section "${section.title}", line ${l.n}: "${v}" in ${c.label || c.key} is not ${type.what}`);
      }
      row[c.key] = type.value(v);
    });
    return row;
  });
}

/**
 * the report read by its configuration: { title (match), header: { key: match }, marked,
 * sections: { key: { rows } } }; a skipped section is not kept
 */
export function parsePrintReport(text, config) {
  const lines = reportLines(text);
  const titles = new Map(config.sections.map((s) => [squash(s.title), s]));
  const title = config.title.exec((lines[0]?.text || '').trim());
  if (!title) throw new Error(`line 1: "${(lines[0]?.text || '').trim().slice(0, 80)}" is not the report's title`);
  const starts = [];
  lines.forEach((l, i) => {
    const s = titles.get(squash(l.text));
    if (s) starts.push({ s, i });
  });
  const seen = new Set();
  starts.forEach(({ s, i }) => {
    if (seen.has(s.key)) throw new Error(`line ${lines[i].n}: section "${s.title}" a second time`);
    seen.add(s.key);
  });
  const missing = config.sections.find((s) => !seen.has(s.key));
  if (missing) throw new Error(`section "${missing.title}" is missing`);
  const head = lines.slice(1, starts.length ? starts[0].i : lines.length);
  const header = {};
  (config.header || []).forEach((h) => {
    const m = head.map((l) => h.re.exec(l.text.trim())).find(Boolean);
    if (!m) throw new Error(`header: no line "${h.label || h.key}"`);
    header[h.key] = m;
  });
  const marked = Boolean(config.marker && head.some((l) => config.marker.test(l.text)));
  const sections = {};
  starts.forEach(({ s, i }, k) => {
    if (s.skip) return;
    const end = k + 1 < starts.length ? starts[k + 1].i : lines.length;
    sections[s.key] = { rows: readSection(s, lines.slice(i + 1, end)) };
  });
  return {
    title, header, marked, sections,
  };
}
