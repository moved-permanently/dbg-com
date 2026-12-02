/**
 * CSV for the Import Center connectors (order 161): bytes to text, the separator, the records.
 *
 * Encoding, detected and not guessed: a UTF-8 byte order mark (EF BB BF) means UTF-8. Without
 * it the bytes are decoded as strict UTF-8, and if that fails (a byte sequence UTF-8 does not
 * allow), as Windows-1252. That works because text with umlauts, ß or ® in Windows-1252 is
 * almost never valid UTF-8: "ä" is the single byte E4, which in UTF-8 must be followed by two
 * continuation bytes (80-BF), and ordinary text after an umlaut is not. Plain ASCII reads the same
 * either way and is reported as UTF-8. Windows-1252 is Latin-1 plus 27 characters in 80-9F (€, ‚,
 * „, …, curly quotes, Š, Ž, Œ, ™); the table is below, so nothing depends on which encodings the
 * runtime's TextDecoder knows.
 *
 * Records: RFC 4180 with the separator ',' ';' or tab, found in the header line outside quotes
 * (the most frequent of the three; ',' when there is none). Quoted fields may hold the separator,
 * "" for a quote and line breaks; lines end with CRLF or LF. Headers are kept as written (a
 * header with a space such as "BLOCK _TRADE_MINIMUM_SIZE" stays so). A record with another field
 * count than the header refuses the file, naming the line. Tests: test/import-connectors.test.mjs.
 */
import { ApiError } from '../api/errors.js';

const refuse = (message) => new ApiError(400, 'refused', message);

// Windows-1252 0x80-0x9F (undefined bytes as U+FFFD, as browsers decode them)
const CP1252_HIGH = [
  0x20ac, 0xfffd, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021,
  0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0xfffd, 0x017d, 0xfffd,
  0xfffd, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0xfffd, 0x017e, 0x0178,
];

function windows1252(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    out += String.fromCharCode(b >= 0x80 && b <= 0x9f ? CP1252_HIGH[b - 0x80] : b);
  }
  return out;
}

/** { text, encoding: 'utf-8-bom' | 'utf-8' | 'windows-1252' } of a file's bytes */
export function decodeBytes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(b.subarray(3)), encoding: 'utf-8-bom' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' };
  } catch {
    return { text: windows1252(b), encoding: 'windows-1252' };
  }
}

/** the separator of the first line (outside quotes): ';', ',' or tab; ',' when none occurs */
export function detectDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  const [best, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return n ? best : ',';
}

/** the records of a CSV text (arrays of fields); empty lines are left out */
export function csvRecords(text, delimiter) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  let started = false;
  const endField = () => { record.push(field); field = ''; };
  const endRecord = () => {
    endField();
    if (record.length > 1 || record[0] !== '') records.push(record);
    record = [];
    started = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') {
      quoted = true;
      started = true;
    } else if (ch === delimiter) {
      endField();
      started = true;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRecord();
    } else {
      field += ch;
      started = true;
    }
  }
  if (started || field) endRecord();
  return records;
}

/**
 * a CSV file read whole: { encoding, delimiter, header, records: [{ header: value }] }; refused
 * (400) when it is empty or a record has another field count than the header
 */
export function readCsv(bytes, { delimiter = null } = {}) {
  const { text, encoding } = decodeBytes(bytes);
  if (!text.trim()) throw refuse('the file is empty');
  const sep = delimiter || detectDelimiter(text);
  const [head, ...rest] = csvRecords(text, sep);
  const header = head.map((h) => h.trim());
  const records = rest.map((fields, i) => {
    if (fields.length !== header.length) {
      throw refuse(`line ${i + 2}: ${fields.length} fields, the header has ${header.length}`);
    }
    return Object.fromEntries(header.map((h, j) => [h, fields[j]]));
  });
  return {
    encoding, delimiter: sep, header, records,
  };
}
