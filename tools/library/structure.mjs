/**
 * The block library as the Edit Block extension reads it (adobe-rnd/ew-extensions
 * tools/block-editor, pinned a3133e0): document.js describeBlock() / contentFields() /
 * describeField(), library.js parseVariants() / getBlockTableHtml() / getBlockFieldTemplate(),
 * fields.js buildBlockFieldDefinitions() / resolveBlockFields() / matchFieldCount(), on linkedom
 * instead of the browser DOM. Pure: nothing here reads files or the network.
 *
 * A cell's fields are its child elements (a blockquote counts by its children), or the cell
 * itself when it has none; a field is an image (it holds an img), a list (ul/ol) or text.
 * Library documents are read as stored (the extension reads them from content.da.live); page
 * blocks with normalize: true, as the DA editor stores a cell (inline runs become paragraphs).
 * Unit tests: test/library-structure.test.mjs. Builder: build-library.mjs, checker:
 * check-library.mjs.
 */
// eslint-disable-next-line import/no-extraneous-dependencies -- a dev tool, never served
import { parseHTML } from 'linkedom';

const INLINE = new Set(['A', 'ABBR', 'B', 'BR', 'CODE', 'EM', 'I', 'IMG', 'PICTURE', 'SMALL', 'SPAN',
  'STRONG', 'SUB', 'SUP', 'U', 'S', 'DEL', 'INS', 'MARK', 'TIME']);

export const parse = (html) => parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;

/** fields.js normalizeBlockName / normalizeVariant */
const normalizeName = (name) => (name || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
const normalizeVariant = (value) => (value || '').split(',').map(normalizeName).sort().join(',');

/** The key the extension matches a block to library tables by: name and sorted options. */
export const variantKey = (name, variant) => `${normalizeName(name)}|${normalizeVariant(variant)}`;

/** Wraps runs of inline nodes of a cell in paragraphs (the DA editor's schema). */
export function normalizeCell(cell) {
  const doc = cell.ownerDocument;
  let run = null;
  [...cell.childNodes].forEach((node) => {
    const inline = node.nodeType === 3 || (node.nodeType === 1 && INLINE.has(node.tagName));
    if (!inline) {
      run = null;
      return;
    }
    if (node.nodeType === 3 && !node.textContent.trim() && !run) {
      node.remove();
      return;
    }
    if (!run) {
      run = doc.createElement('p');
      cell.insertBefore(run, node);
    }
    run.append(node);
  });
  cell.querySelectorAll(':scope > p').forEach((p) => {
    if (!p.textContent.trim() && !p.querySelector('img, picture')) p.remove();
  });
  return cell;
}

/** document.js contentFields() */
function contentFields(cell) {
  if (!cell.children.length) return [cell];
  return [...cell.children].flatMap((el) => (el.tagName === 'BLOCKQUOTE' ? [...el.children] : [el]));
}

/** document.js describeField(), reduced to what matching needs; tag and link for labels */
function describeField(el) {
  const img = el.tagName === 'IMG' ? el : el.querySelector('img');
  if (img) return { type: 'image', value: img.getAttribute('src') || '', tag: el.tagName };
  if (el.tagName === 'UL' || el.tagName === 'OL') return { type: 'list', value: el.textContent.trim(), tag: el.tagName };
  const links = [...el.querySelectorAll('a')];
  const text = el.textContent.trim();
  const link = links.length === 1 && links[0].textContent.trim() === text && text !== '';
  return {
    type: 'text',
    value: text,
    tag: el.tagName,
    ...(link ? { link: true, button: !!el.querySelector('strong a, b a, a strong, a b') } : {}),
  };
}

/** The key of a key/value row (two cells, the first a short plain label), else ''. */
function keyOf(row) {
  const [k] = row.children;
  if (row.children.length !== 2 || !k) return '';
  const text = k.textContent.trim();
  if (!text || text.length > 40 || k.querySelector('img, a, ul, ol, h1, h2, h3, h4, h5, h6')) return '';
  if (k.querySelectorAll('p').length > 1) return '';
  return text.toLowerCase();
}

/**
 * A block div (<div class="name opts"><div row><div cell>…) as describeBlock() sees the table
 * getBlockTableHtml() builds from it: the last cell of a short row spans the remaining columns.
 */
export function describeBlockDiv(block, { normalize = false } = {}) {
  const [name, ...variants] = block.className.trim().split(/\s+/);
  const rows = [...block.children];
  const maxCols = Math.max(1, ...rows.map((r) => r.children.length));
  return {
    name,
    variant: variants.join(', '),
    maxCols,
    rows: rows.map((row) => ({
      key: keyOf(row),
      cells: [...row.children].map((cell, i) => {
        const c = normalize ? normalizeCell(cell.cloneNode(true)) : cell;
        const short = row.children.length < maxCols && i === row.children.length - 1;
        const span = short ? maxCols - i : 1;
        return { colspan: span, fields: contentFields(c).map(describeField) };
      }),
    })),
  };
}

/** fields.js matchFieldCount(): image-only cells may carry empty spacer paragraphs. */
export function matchFieldCount(fields, count) {
  if (fields.length === count) return fields;
  const content = fields.filter((f) => f.type !== 'text' || f.value);
  return content.length === count && content.every((f) => f.type === 'image') ? content : fields;
}

const isMeta = (el) => el?.classList?.contains('library-metadata');

/**
 * library.js parseVariants(): every div table of a library document but library-metadata, with
 * the heading right before it (or before its metadata) and the metadata right after it, else
 * right before it, else inside it. Values: description, searchtags, …; fields: the nested table.
 */
export function libraryEntries(html) {
  const doc = parse(html);
  const elements = [...doc.querySelectorAll('body > div, main > div')].flatMap((s) => [...s.children]);
  return elements.filter((el) => el.tagName === 'DIV' && !isMeta(el)).map((block) => {
    const prev = isMeta(block.previousElementSibling)
      ? block.previousElementSibling.previousElementSibling : block.previousElementSibling;
    const [name, ...variants] = block.className.trim().split(/\s+/);
    const entry = {
      heading: /^H[1-6]$/.test(prev?.tagName || '') ? prev.textContent.trim() : '',
      name,
      variant: variants.join(', '),
      block,
    };
    const meta = (isMeta(block.nextElementSibling) && block.nextElementSibling)
      || (isMeta(block.previousElementSibling) && block.previousElementSibling)
      || block.querySelector('.library-metadata');
    [...(meta?.children || [])].forEach((row) => {
      const key = row.children[0]?.textContent.trim().toLowerCase();
      const value = row.children[1];
      if (key === 'fields') entry.fields = value?.querySelector('table') ?? value?.textContent.trim();
      else if (key && value?.textContent.trim()) entry[key] = value.textContent.trim();
    });
    return entry;
  });
}

const tableRows = (table) => [...table.querySelectorAll('tr')]
  .filter((tr) => tr.closest('table') === table);

/**
 * fields.js buildBlockFieldDefinitions(): the definitions of an entry (IGNORE fields only with
 * includeIgnored) and, instead of the thrown error, its message in errors ('no fields' when the
 * entry has none).
 */
export function fieldDefinitions(entry, { multi = false, includeIgnored = false } = {}) {
  if (!entry.fields) return { defs: [], errors: ['no fields'] };
  if (typeof entry.fields === 'string') return { defs: [], errors: ['Block fields metadata must be a table with a Fields header.'] };
  const template = describeBlockDiv(entry.block);
  const rows = tableRows(entry.fields);
  if (!rows.length || rows[0].children.length !== 1 || rows[0].textContent.trim().toLowerCase() !== 'fields') {
    return { defs: [], errors: ['Block fields metadata must be a table with a Fields header.'] };
  }
  if (rows.length !== (multi ? 2 : template.rows.length + 1) || (multi && !template.rows.length)) {
    return {
      defs: [],
      errors: [multi
        ? `Multi-item block fields metadata rows must contain exactly two rows (${rows.length} rows).`
        : `Block fields metadata rows do not match the library template (${rows.length - 1} label rows, ${template.rows.length} template rows).`],
    };
  }
  const defs = [];
  const errors = [];
  rows.slice(1).forEach((row, rowIndex) => {
    const trow = template.rows[rowIndex];
    const cells = [...row.children];
    if (cells.length !== trow.cells.length) {
      errors.push(`Block fields metadata cells do not match the library template (row ${rowIndex + 1}: ${cells.length} cells, the template ${trow.cells.length}).`);
      return;
    }
    cells.forEach((cell, cellIndex) => {
      const labels = cell.children.length
        ? [...cell.children].map((el) => el.textContent.trim()) : [cell.textContent.trim()];
      const fields = matchFieldCount(trow.cells[cellIndex].fields, labels.length);
      if (labels.length !== fields.length) {
        errors.push(`Block field names do not match the library template content (row ${rowIndex + 1} cell ${cellIndex + 1}: ${labels.length} labels, ${fields.length} fields).`);
        return;
      }
      labels.forEach((label, fieldIndex) => {
        if (!includeIgnored && (!label || label.toUpperCase() === 'IGNORE')) return;
        defs.push({
          label,
          rowIndex,
          cellIndex,
          fieldIndex,
          type: fields[fieldIndex].type,
          rowCount: template.rows.length,
          cellCount: trow.cells.length,
          fieldCount: fields.length,
        });
      });
    });
  });
  return errors.length ? { defs: [], errors } : { defs, errors };
}

/**
 * fields.js resolveBlockFields() over a page block: the fields that do not resolve, as short
 * messages (empty: every labelled field of every item resolves). Multi: every row is an item.
 */
export function resolveBlock(block, defs, { multi = false } = {}) {
  const d = describeBlockDiv(block, { normalize: true });
  if (!defs.length) return [];
  if (!multi && d.rows.length !== defs[0].rowCount) return [`${d.rows.length} rows, the library ${defs[0].rowCount}`];
  const items = multi ? d.rows.map((_, i) => i) : [null];
  const issues = [];
  items.forEach((itemIndex) => {
    defs.forEach((def) => {
      const ri = multi ? itemIndex : def.rowIndex;
      const row = d.rows[ri];
      const where = `row ${ri + 1}`;
      if (!row || row.cells.length !== def.cellCount) {
        issues.push(`${where}: ${row ? row.cells.length : 0} cells, the library ${def.cellCount}`);
        return;
      }
      const fields = matchFieldCount(row.cells[def.cellIndex].fields, def.fieldCount);
      if (fields.length < def.fieldCount) {
        issues.push(`${where} cell ${def.cellIndex + 1}: ${fields.length} fields, the library ${def.fieldCount}`);
        return;
      }
      const field = fields[def.fieldIndex];
      if (field.type !== def.type) issues.push(`${where} cell ${def.cellIndex + 1} "${def.label}": ${field.type}, the library ${def.type}`);
    });
  });
  return [...new Set(issues)];
}

/** fields.js blockFieldStructure(): compared when an entry's labels are all IGNORE */
function structure(d, multi) {
  return JSON.stringify((multi ? d.rows.slice(0, 1) : d.rows).map((row) => row.cells.map((cell) => {
    const types = cell.fields.map((f) => f.type);
    const images = cell.fields.filter((f) => f.type === 'image').length;
    return [types, images ? matchFieldCount(cell.fields, images).map((f) => f.type) : null];
  })));
}

/**
 * library.js fieldFit(): 0 no fields, 1 invalid fields, 2 valid but the page block does not
 * resolve, 3 it resolves.
 */
export function entryFit(entry, block, multi) {
  if (!entry.fields) return 0;
  const { defs, errors } = fieldDefinitions(entry, { multi, includeIgnored: true });
  if (errors.length) return 1;
  if (!block) return 2;
  const fits = defs.length
    ? !resolveBlock(block, defs, { multi }).length
    : structure(describeBlockDiv(block, { normalize: true }), multi)
      === structure(describeBlockDiv(entry.block), multi);
  return fits ? 3 : 2;
}

/** library.js getBlockFieldTemplate(): the first entry with the best fit (entries of one key). */
export function pickEntry(entries, block, multi) {
  return entries.map((e) => ({ e, fit: entryFit(e, block, multi) }))
    .reduce((best, x) => (!best || x.fit > best.fit ? x : best), null)?.e || null;
}
