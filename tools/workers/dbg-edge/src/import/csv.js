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
import { chunksOf } from './sources.js';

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

/**
 * Windows-1252 bytes as text, fast for large chunks (order 202): the bytes as UTF-16 code units,
 * turned into a string 8,192 at a time
 */
export function windows1252Chunk(bytes) {
  const units = new Uint16Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    units[i] = b >= 0x80 && b <= 0x9f ? CP1252_HIGH[b - 0x80] : b;
  }
  let out = '';
  for (let i = 0; i < units.length; i += 8192) {
    out += String.fromCharCode.apply(null, units.subarray(i, i + 8192));
  }
  return out;
}

const QUOTE = 34;
const LF = 10;
const CR = 13;

/**
 * csvRecords chunk by chunk (order 202): push(text) answers the records the text completed,
 * end() the last one; the same records as csvRecords of the whole text, split anywhere (inside a
 * quoted field, between "" or between CR and LF). After count() each record comes as its number
 * of fields, without the field texts (the rows of a target that keeps none).
 */
export function csvParser(delimiter) {
  const D = delimiter.charCodeAt(0);
  let record = [];
  let field = '';
  let quoted = false;
  let started = false;
  let quoteAtEnd = false; // a '"' ended the last chunk inside a quoted field
  let crAtEnd = false; // a CR ended the last chunk (an LF after it belongs to it)
  // counting (after the header, for a target that keeps no rows): field counts, no field texts
  let counting = false;
  let filled = false; // the field being read has a character (counting)
  let fields = 0;
  let firstFilled = false;
  const add = (s, from, to) => {
    if (to <= from) return;
    if (counting) filled = true;
    else field += s.slice(from, to);
  };
  const addQuote = () => {
    if (counting) filled = true;
    else field += '"';
  };
  const endField = () => {
    if (counting) {
      fields += 1;
      if (fields === 1) firstFilled = filled;
      filled = false;
      return;
    }
    record.push(field);
    field = '';
  };
  const endRecord = (out) => {
    endField();
    if (counting) {
      if (fields > 1 || firstFilled) out.push(fields);
      fields = 0;
      firstFilled = false;
    } else if (record.length > 1 || record[0] !== '') out.push(record);
    record = [];
    started = false;
  };
  const push = (s) => {
    const out = [];
    let i = 0;
    if (crAtEnd && s.length) {
      crAtEnd = false;
      if (s.charCodeAt(0) === LF) i = 1;
    }
    if (quoteAtEnd && i < s.length) {
      quoteAtEnd = false;
      if (s.charCodeAt(i) === QUOTE) {
        addQuote();
        i += 1;
      } else quoted = false;
    }
    while (i < s.length) {
      if (quoted) {
        const q = s.indexOf('"', i);
        if (q < 0) {
          add(s, i, s.length);
          break;
        }
        add(s, i, q);
        if (q + 1 >= s.length) {
          quoteAtEnd = true;
          break;
        }
        if (s.charCodeAt(q + 1) === QUOTE) {
          addQuote();
          i = q + 2;
        } else {
          quoted = false;
          i = q + 1;
        }
      } else {
        let j = i;
        while (j < s.length) {
          const c = s.charCodeAt(j);
          if (c === D || c === LF || c === CR || c === QUOTE) break;
          j += 1;
        }
        if (j > i) {
          add(s, i, j);
          started = true;
        }
        if (j >= s.length) break;
        const c = s.charCodeAt(j);
        i = j + 1;
        if (c === QUOTE) {
          quoted = true;
          started = true;
        } else if (c === D) {
          endField();
          started = true;
        } else {
          if (c === CR) {
            if (i >= s.length) crAtEnd = true;
            else if (s.charCodeAt(i) === LF) i += 1;
          }
          endRecord(out);
        }
      }
    }
    return out;
  };
  const end = () => {
    const out = [];
    if (quoteAtEnd) {
      quoteAtEnd = false;
      quoted = false;
    }
    if (started || field || filled) endRecord(out);
    return out;
  };
  /** from now on push and end answer each record's field count instead of its fields */
  const count = () => {
    if (counting) return;
    // a record begun in this chunk goes on as counted
    counting = true;
    fields = record.length;
    firstFilled = record.length > 0 && record[0] !== '';
    filled = field !== '';
    record = [];
    field = '';
  };
  return { push, end, count };
}

/** rows kept for a target that writes them: at most this much text (the noop count keeps none) */
export const CSV_KEEP_MAX = 25 * 1024 * 1024;

class NotUtf8 extends Error {}

/** one pass over the chunks in one encoding ('utf-8' also finds a BOM) */
async function csvPass(chunks, encoding, { delimiter, keep, keepMax }) {
  let decoder = null;
  let used = encoding;
  let head = new Uint8Array(0); // the first bytes, until a BOM can be seen
  let pending = ''; // the text before the separator is known (the first line)
  let parser = null;
  let sep = delimiter;
  let header = null;
  let line = 1;
  let count = 0;
  let kept = 0;
  let anyText = false;
  const records = keep ? [] : null;
  const take = (list) => {
    list.forEach((fields) => {
      if (!header) {
        header = fields.map((h) => h.trim());
        // the rows are counted, not kept: the parser answers field counts from here on
        if (!keep) parser.count();
        return;
      }
      line += 1;
      const n = typeof fields === 'number' ? fields : fields.length;
      if (n !== header.length) throw refuse(`line ${line}: ${n} fields, the header has ${header.length}`);
      count += 1;
      if (keep) {
        kept += fields.reduce((sum, f) => sum + f.length + 1, 0);
        if (kept > keepMax) throw refuse(`more than ${keepMax} bytes of rows for a target that writes them`);
        records.push(Object.fromEntries(header.map((h, j) => [h, fields[j]])));
      }
    });
  };
  const text = (t) => {
    if (!t) return;
    if (!anyText && /\S/.test(t)) anyText = true;
    if (!parser) {
      pending += t;
      // the separator is read from the first line
      if (!/[\r\n]/.test(pending) && pending.length < 65536) return;
      sep = sep || detectDelimiter(pending);
      parser = csvParser(sep);
      const all = pending;
      pending = '';
      take(parser.push(all));
      return;
    }
    take(parser.push(t));
  };
  const decode = (bytes, last = false) => {
    if (used === 'windows-1252') return windows1252Chunk(bytes);
    try {
      return decoder.decode(bytes, { stream: !last });
    } catch {
      throw new NotUtf8();
    }
  };
  const start = (bytes) => {
    if (encoding === 'utf-8' && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      used = 'utf-8-bom';
      decoder = new TextDecoder('utf-8');
      return bytes.subarray(3);
    }
    if (encoding === 'utf-8') decoder = new TextDecoder('utf-8', { fatal: true });
    return bytes;
  };
  // eslint-disable-next-line no-restricted-syntax -- the chunks come one after the other
  for await (const chunk of chunks) {
    if (chunk.length) {
      if (head) {
        const joined = new Uint8Array(head.length + chunk.length);
        joined.set(head);
        joined.set(chunk, head.length);
        if (joined.length < 3 && encoding === 'utf-8') head = joined;
        else {
          head = null;
          text(decode(start(joined)));
        }
      } else text(decode(chunk));
    }
  }
  if (head) text(decode(start(head)));
  if (decoder) text(decode(new Uint8Array(0), true));
  if (!anyText) throw refuse('the file is empty');
  if (!parser) {
    sep = sep || detectDelimiter(pending);
    parser = csvParser(sep);
    take(parser.push(pending));
  }
  take(parser.end());
  return {
    encoding: used, delimiter: sep, header: header || [], records, count, ...(keep ? { kept } : {}),
  };
}

/**
 * a stored CSV read as a stream (order 202): open() answers its bytes as a stream or an async
 * iterable of chunks, and is called again when the bytes are no UTF-8 (then Windows-1252).
 * { encoding, delimiter, header, records (keep) or null, count }; refused (400) as readCsv.
 */
export async function readCsvStream(open, {
  delimiter = null, keep = true, keepMax = CSV_KEEP_MAX,
} = {}) {
  const opts = { delimiter, keep, keepMax };
  const chunks = async () => {
    const s = await open();
    return typeof s.getReader === 'function' ? chunksOf(s) : s;
  };
  try {
    return await csvPass(await chunks(), 'utf-8', opts);
  } catch (e) {
    if (!(e instanceof NotUtf8)) throw e;
    return csvPass(await chunks(), 'windows-1252', opts);
  }
}
