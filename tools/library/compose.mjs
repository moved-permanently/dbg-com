/**
 * The pure parts of build-library.mjs: an entry's heading, its field labels and Fields table
 * (the README of adobe-rnd/ew-extensions tools/block-editor, a3133e0), its library-metadata
 * table, the usage sentence and the multi-sheet index (blocks, editor, options).
 * Unit tests: test/library-compose.test.mjs.
 */
import { normalizeCell } from './structure.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * "<Block title>: <plain words> (<options exactly as in the table header>)", for the default
 * "<Block title>: <plain words>" or the title alone. da-live and the extension read the last
 * (…) of a heading as the options, so the plain words carry none.
 */
export function headingText(title, words, variant) {
  if (/[()]/.test(words)) throw new Error(`plain words with parentheses: ${words}`);
  const base = words ? `${title}: ${words}` : title;
  return variant ? `${base} (${variant})` : base;
}

/** a field's label by its kind: Image, List, Heading, Button (bold link), Link or Text */
const kind = (f) => {
  if (f.type === 'image') return 'Image';
  if (f.type === 'list') return 'List';
  if (/^H[1-6]$/.test(f.tag)) return 'Heading';
  if (f.link) return f.button ? 'Button' : 'Link';
  return 'Text';
};

/**
 * The labels of a template row, per cell one per field: given ones (per cell, by position)
 * first, the kind for the rest, numbered when a kind repeats in a cell ("Text", "Text 2").
 * A key/value row hides its key (IGNORE) and names the value after the key.
 */
export function defaultLabels(row, given = []) {
  if (row.key) {
    const name = row.key.charAt(0).toUpperCase() + row.key.slice(1);
    return [['IGNORE'], [given[1]?.[0] || name]];
  }
  return row.cells.map((cell, ci) => {
    const seen = new Map();
    return cell.fields.map((f, fi) => {
      if (given[ci]?.[fi]) return given[ci][fi];
      const k = kind(f);
      seen.set(k, (seen.get(k) || 0) + 1);
      return seen.get(k) > 1 ? `${k} ${seen.get(k)}` : k;
    });
  });
}

/** The Fields table: a single "Fields" cell spanning the columns, then rows mirroring the rows. */
export function fieldsTableHtml(rows, labelRows) {
  if (rows.length !== labelRows.length) throw new Error(`${rows.length} rows, ${labelRows.length} label rows`);
  const cols = Math.max(1, ...rows.map((r) => r.cells.length));
  const td = (span, inner) => `<td${span > 1 ? ` colspan="${span}"` : ''}>${inner}</td>`;
  const body = rows.map((row, ri) => `<tr>${row.cells.map((cell, ci) => td(cell.colspan, labelRows[ri][ci].map((l) => `<p>${esc(l)}</p>`).join(''))).join('')}</tr>`);
  return `<table><tbody><tr>${td(cols, '<p>Fields</p>')}</tr>${body.join('')}</tbody></table>`;
}

/** The library-metadata table: description, searchtags, fields, in this order (given ones). */
export function metadataHtml({ description, searchtags, fields }) {
  const row = (k, v) => `<div><div><p>${k}</p></div><div>${v}</div></div>`;
  return `<div class="library-metadata">${[
    description ? row('description', `<p>${esc(description)}</p>`) : '',
    searchtags ? row('searchtags', `<p>${esc(searchtags)}</p>`) : '',
    fields ? row('fields', fields) : '',
  ].join('')}</div>`;
}

/** "Used on N pages, e.g. /path." with the first path in order. */
export function usageSentence(pages) {
  const sorted = [...pages].sort();
  if (!sorted.length) return 'Not used on a page yet.';
  if (sorted.length === 1) return `Used on 1 page: ${sorted[0]}.`;
  return `Used on ${sorted.length} pages, e.g. ${sorted[0]}.`;
}

/** The index as a DA multi-sheet: blocks first (the extension reads the first sheet). */
export function indexSheets({ blocks, editor = [], options = [] }) {
  const sheets = { blocks, editor, options };
  const names = Object.keys(sheets).filter((n) => sheets[n].length);
  const json = {};
  names.forEach((n) => {
    json[n] = {
      total: sheets[n].length, offset: 0, limit: sheets[n].length, data: sheets[n],
    };
  });
  return {
    ...json, ':version': 3, ':names': names, ':type': 'multi-sheet',
  };
}

/** A block's HTML with every cell as the DA editor stores it (inline runs in paragraphs). */
export function normalizeBlockHtml(block) {
  const copy = block.cloneNode(true);
  [...copy.children].forEach((row) => [...row.children].forEach(normalizeCell));
  return copy.outerHTML;
}
