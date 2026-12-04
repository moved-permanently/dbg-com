/**
 * The Import Center's connectors (order 161): a plan names one, and the connector turns the
 * plan's file into what the plan's target writes. Four names are registered: csv and zip-csv
 * work here; xls and pdf-as-is are placeholders for order 162 (they refuse with 501 until
 * registerConnector replaces them).
 *
 * The interface, kept small:
 *
 *   {
 *     ready: true,                      // false: a registered name that is not built yet
 *     accepts: ['.csv'],                // file name endings it reads (lowercase)
 *     description: 'CSV, , or ;, …',    // one line for /api/import/plans and the monitor
 *     streams: true,                    // order 202: reads { name, source, keep } (sources.js)
 *     read: async ({ name, bytes }, plan) => ({ files: [
 *       { name, header, records, encoding, delimiter },   // a table: records as { header: value }
 *       // or, for a file kept as it is (pdf-as-is): { name, bytes, contentType }
 *     ] }),
 *   }
 *
 * read() refuses a file by throwing ApiError(400, 'refused', '<file>: <reason>'); nothing has
 * been written then. Connectors read; writing is the target's job (plan-targets.js), after the
 * whole file was read and mapped. Tests: test/import-connectors.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { readCsvStream, CSV_KEEP_MAX } from './csv.js';
import { zipEntries } from './zip.js';
import { bytesSource } from './sources.js';
import { wholeReadRefusal } from './drop-store.js';

const refuse = (message) => new ApiError(400, 'refused', message);
const endsWithAny = (name, list) => list.some((e) => String(name).toLowerCase().endsWith(e));

/** the plan's file as ranges and streams (order 202): a stored drop, or bytes in memory */
const asSource = (input) => input.source
  || bytesSource(input.name, input.bytes || new Uint8Array(0));
const named = (name, e) => (e instanceof ApiError && !e.message.startsWith(`${name}: `) ? refuse(`${name}: ${e.message}`) : e);

const csv = {
  ready: true,
  streams: true,
  accepts: ['.csv', '.txt'],
  description: 'CSV: , ; or tab, quoted fields, CRLF or LF, UTF-8 (with or without BOM) or Windows-1252',
  read: async (input, plan = {}) => {
    const source = asSource(input);
    try {
      const file = await readCsvStream(() => source.stream(0, source.size), {
        delimiter: plan.delimiter || null, keep: input.keep !== false,
      });
      return { files: [{ name: input.name, ...file }] };
    } catch (e) {
      throw named(input.name, e);
    }
  },
};

const zipCsv = {
  ready: true,
  streams: true,
  accepts: ['.zip'],
  description: 'ZIP of CSV files: each CSV read as by csv; one refused file refuses the ZIP',
  read: async (input, plan = {}) => {
    const { name } = input;
    // order 202: the end, the directory, then entry by entry as streams (zip.js zipEntries)
    const entries = await zipEntries(asSource(input));
    const csvs = entries.filter((f) => endsWithAny(f.name, ['.csv']));
    if (!csvs.length) throw refuse(`${name}: the ZIP holds no CSV file`);
    const other = entries.find((f) => !endsWithAny(f.name, ['.csv']));
    if (other) throw refuse(`${name}: the ZIP holds ${other.name}; only CSV files are read`);
    const files = [];
    let kept = 0;
    // one after the other: the first refused file ends the read (nothing is written)
    for (let i = 0; i < csvs.length; i += 1) {
      const entry = csvs[i];
      try {
        // eslint-disable-next-line no-await-in-loop
        const file = await readCsvStream(() => entry.open(), {
          delimiter: plan.delimiter || null,
          keep: input.keep !== false,
          keepMax: CSV_KEEP_MAX - kept,
        });
        kept += file.kept || 0;
        files.push({ name: entry.name, ...file });
      } catch (e) {
        throw named(entry.name, e);
      }
    }
    return { files };
  },
};

const pending = (description) => ({
  ready: false, accepts: [], description, read: null,
});

/** the registered connectors, in the order /api/import/plans lists them */
export const CONNECTORS = {
  csv,
  xls: pending('XLS (Excel 97-2003), order 162'),
  'zip-csv': zipCsv,
  'pdf-as-is': pending('PDF kept as it is, order 162'),
};

export const connectorNames = () => Object.keys(CONNECTORS);

/** registers a connector; a placeholder (ready false) may be replaced, a working one not */
export function registerConnector(name, connector) {
  if (CONNECTORS[name]?.ready) throw new Error(`connector ${name} is already registered`);
  if (typeof connector?.read !== 'function') throw new Error(`connector ${name} needs read()`);
  CONNECTORS[name] = {
    accepts: [], description: '', ...connector, ready: connector.ready !== false,
  };
}

/**
 * the connector's reading of one file: { files }; refused (400) or not built yet (501). The file
 * is { name, bytes } or (order 202) { name, source, keep }: a connector that streams (csv,
 * zip-csv) reads the source in ranges; any other gets the bytes, read whole (at most 10 MB).
 */
export async function runConnector(name, file, plan = {}) {
  const connector = Object.hasOwn(CONNECTORS, name) ? CONNECTORS[name] : null;
  if (!connector) throw refuse(`unknown connector "${name}" (known: ${connectorNames().join(', ')})`);
  if (!connector.ready) throw new ApiError(501, 'not-built', `the connector ${name} is not built yet (order 162)`);
  if (connector.accepts.length && !endsWithAny(file.name, connector.accepts)) {
    throw refuse(`${file.name}: the connector ${name} reads ${connector.accepts.join(', ')} files`);
  }
  if (connector.streams || file.bytes || !file.source) return connector.read(file, plan);
  const tooLarge = wholeReadRefusal(name, file.source.size);
  if (tooLarge) throw refuse(`${file.name}: ${tooLarge}`);
  const bytes = await file.source.read(0, file.source.size);
  return connector.read({ name: file.name, bytes }, plan);
}
