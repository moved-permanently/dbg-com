/**
 * A plan's column mapping (order 161): the sheet's "columns" cell, "COLUMN=field; COLUMN=field",
 * names which column of the file fills which field of the target's rows. applyMapping applies it
 * to every record; a column the file lacks, or a required field left empty, refuses the whole
 * file (nothing is written). Tests: test/import-connectors.test.mjs.
 */
import { ApiError } from '../api/errors.js';

const refuse = (message) => new ApiError(400, 'refused', message);

/** [{ from, to }] of "COLUMN=field; …" (also one pair a line); [] for an empty cell */
export function parseMapping(text) {
  return String(text || '').split(/[;\n]/).map((p) => p.trim()).filter(Boolean)
    .map((pair) => {
      const at = pair.indexOf('=');
      if (at < 1 || at === pair.length - 1) throw new Error(`"${pair}": write the mapping as COLUMN=field`);
      return { from: pair.slice(0, at).trim(), to: pair.slice(at + 1).trim() };
    });
}

/** the target rows of one read file ({ name, header, records }) */
export function applyMapping(file, mapping, { required = [] } = {}) {
  const missing = mapping.find((m) => !file.header.includes(m.from));
  if (missing) throw refuse(`${file.name} has no column ${missing.from}`);
  return file.records.map((record, i) => {
    const row = Object.fromEntries(mapping.map((m) => [m.to, String(record[m.from] ?? '').trim()]));
    required.forEach((field) => {
      if (!row[field]) {
        const from = mapping.find((m) => m.to === field)?.from || field;
        throw refuse(`${file.name} row ${i + 2}: ${field} (${from}) is empty`);
      }
    });
    return row;
  });
}
