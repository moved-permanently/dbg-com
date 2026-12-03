/**
 * Excel for the xls connector (order 162), no library: old Excel (.xls, BIFF8 in an OLE2
 * compound file: header, FAT and DIFAT, directory, mini stream; the workbook globals' string table
 * and sheet list, then each sheet's cells: LABELSST, LABEL, NUMBER, RK, MULRK, BOOLERR, FORMULA)
 * and .xlsx (the ZIP reader of zip.js, workbook.xml, its relations, sharedStrings.xml and each
 * sheet's XML). Under 12 KB of source, against about 900 KB for SheetJS; the connector loads it
 * only when a plan reads Excel. Not read: BIFF5 and older, encrypted workbooks, dates as dates
 * (a date cell is its serial number). Tests: test/dbg-edge-xls.test.mjs.
 */
/* eslint-disable no-bitwise -- the compound file and RK numbers are bit fields */
import { ApiError } from '../api/errors.js';
import { unzip } from './zip.js';

const refuse = (m) => new ApiError(400, 'refused', m);
const damaged = (what) => refuse(`the Excel file is damaged (${what})`);
const END = 0xfffffffe;

/** the number of an RK record: integer or the upper 30 bits of a double, maybe divided by 100 */
export function rkValue(rk) {
  let v;
  if (rk & 2) v = rk >> 2;
  else {
    const d = new DataView(new ArrayBuffer(8));
    d.setUint32(4, rk & 0xfffffffc, true);
    v = d.getFloat64(0, true);
  }
  return rk & 1 ? v / 100 : v;
}

function compound(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o) => v.getUint32(o, true);
  const size = 1 << v.getUint16(30, true);
  const mini = 1 << v.getUint16(32, true);
  const sector = (id) => {
    const o = (id + 1) * size;
    if (o + size > b.length) throw damaged('a sector is missing');
    return b.subarray(o, o + size);
  };
  const difat = [];
  for (let i = 0; i < 109; i += 1) difat.push(u32(76 + i * 4));
  let next = u32(68);
  for (let n = u32(72); n > 0 && next < END; n -= 1) {
    const s = new DataView(sector(next).buffer, sector(next).byteOffset, size);
    for (let i = 0; i < size / 4 - 1; i += 1) difat.push(s.getUint32(i * 4, true));
    next = s.getUint32(size - 4, true);
  }
  const fat = [];
  difat.slice(0, u32(44)).forEach((id) => {
    const s = sector(id);
    const d = new DataView(s.buffer, s.byteOffset, size);
    for (let i = 0; i < size / 4; i += 1) fat.push(d.getUint32(i * 4, true));
  });
  const chain = (start, table) => {
    const ids = [];
    for (let id = start; id < END; id = table[id]) {
      if (id >= table.length || ids.length > table.length) throw damaged('a sector chain');
      ids.push(id);
    }
    return ids;
  };
  const join = (parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    parts.forEach((p) => { out.set(p, at); at += p.length; });
    return out;
  };
  const dir = join(chain(u32(48), fat).map(sector));
  const dv = new DataView(dir.buffer);
  const entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = dv.getUint16(o + 64, true);
    const name = new TextDecoder('utf-16le').decode(dir.subarray(o, o + Math.max(0, len - 2)));
    entries.push({
      name,
      type: dir[o + 66],
      start: dv.getUint32(o + 116, true),
      size: dv.getUint32(o + 120, true),
    });
  }
  const root = entries[0];
  const miniFat = [];
  chain(u32(60), fat).forEach((id) => {
    const s = sector(id);
    const d = new DataView(s.buffer, s.byteOffset, size);
    for (let i = 0; i < size / 4; i += 1) miniFat.push(d.getUint32(i * 4, true));
  });
  const miniStream = root ? join(chain(root.start, fat).map(sector)) : new Uint8Array(0);
  return (wanted) => {
    const e = entries.find((x) => x.type === 2 && wanted.includes(x.name));
    if (!e) return null;
    const data = e.size < u32(56)
      ? join(chain(e.start, miniFat).map((id) => miniStream.subarray(id * mini, id * mini + mini)))
      : join(chain(e.start, fat).map(sector));
    if (data.length < e.size) throw damaged('a stream is short');
    return data.subarray(0, e.size);
  };
}

function biff(w) {
  const v = new DataView(w.buffer, w.byteOffset, w.byteLength);
  const records = [];
  for (let o = 0; o + 4 <= w.length;) {
    const len = v.getUint16(o + 2, true);
    records.push({ type: v.getUint16(o, true), at: o, data: w.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
  }
  // strings that may continue in CONTINUE records: chars of a continued string take a new flag byte
  const reader = (chunks) => {
    let c = 0;
    let p = 0;
    const take = (n) => {
      if (p === chunks[c].length && p + n > p && c + 1 < chunks.length) { c += 1; p = 0; }
      const out = chunks[c].subarray(p, p + n);
      p += n;
      return out;
    };
    const u16 = () => { const x = take(2); return x[0] | (x[1] << 8); };
    const u32 = () => {
      const x = take(4);
      return (x[0] | (x[1] << 8) | (x[2] << 16) | (x[3] << 24)) >>> 0;
    };
    const skip = (n) => {
      let left = n;
      while (left > 0) {
        if (p === chunks[c].length) { c += 1; p = 0; if (c >= chunks.length) return; }
        const k = Math.min(left, chunks[c].length - p);
        p += k; left -= k;
      }
    };
    const str = (cch, flags) => {
      let out = '';
      let wide = flags & 1;
      let left = cch;
      while (left > 0) {
        if (p >= chunks[c].length) { c += 1; p = 0; if (c >= chunks.length) throw damaged('a string'); wide = take(1)[0] & 1; }
        const room = Math.floor((chunks[c].length - p) / (wide ? 2 : 1));
        const k = Math.min(left, room);
        const bytes = take(k * (wide ? 2 : 1));
        out += wide ? new TextDecoder('utf-16le').decode(bytes) : String.fromCharCode(...bytes);
        left -= k;
      }
      return out;
    };
    const rich = (cch16) => {
      const cch = cch16 ? u16() : take(1)[0];
      const flags = take(1)[0];
      const runs = flags & 8 ? u16() : 0;
      const ext = flags & 4 ? u32() : 0;
      const s = str(cch, flags);
      skip(runs * 4 + ext);
      return s;
    };
    return { u32, rich };
  };
  const sst = [];
  const sheets = [];
  let i = 0;
  for (; i < records.length && records[i].type !== 0x000a; i += 1) {
    const r = records[i];
    if (r.type === 0x00fc) {
      const chunks = [r.data];
      for (let k = i + 1; records[k]?.type === 0x003c; k += 1) chunks.push(records[k].data);
      const rd = reader(chunks);
      rd.u32();
      const n = rd.u32();
      for (let k = 0; k < n; k += 1) sst.push(rd.rich(true));
    } else if (r.type === 0x0085) {
      const pos = new DataView(r.data.buffer, r.data.byteOffset, 4).getUint32(0, true);
      if (r.data[5] === 0) sheets.push({ name: reader([r.data.subarray(6)]).rich(false), pos });
    }
  }
  return sheets.map(({ name, pos }) => {
    const rows = [];
    const put = (row, col, value) => {
      while (rows.length <= row) rows.push([]);
      const cells = rows[row];
      while (cells.length < col) cells.push('');
      cells[col] = value;
    };
    let k = records.findIndex((r) => r.at === pos);
    if (k < 0) throw damaged(`sheet ${name}`);
    let pending = null;
    for (k += 1; k < records.length && records[k].type !== 0x000a; k += 1) {
      const { type, data } = records[k];
      const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const row = data.length >= 4 ? d.getUint16(0, true) : 0;
      const col = data.length >= 4 ? d.getUint16(2, true) : 0;
      if (type === 0x00fd) put(row, col, sst[d.getUint32(6, true)] ?? '');
      else if (type === 0x0204) put(row, col, reader([data.subarray(6)]).rich(true));
      else if (type === 0x0203) put(row, col, d.getFloat64(6, true));
      else if (type === 0x027e) put(row, col, rkValue(d.getUint32(6, true)));
      else if (type === 0x00bd) {
        for (let c = col, o = 4; o + 6 <= data.length - 2; c += 1, o += 6) {
          put(row, c, rkValue(d.getUint32(o + 2, true)));
        }
      } else if (type === 0x0205) put(row, col, data[7] ? '' : Boolean(data[6]));
      else if (type === 0x0006) {
        if (d.getUint16(12, true) !== 0xffff) put(row, col, d.getFloat64(6, true));
        else if (data[6] === 0) pending = { row, col };
        else if (data[6] === 1) put(row, col, Boolean(data[8]));
      } else if (type === 0x0207 && pending) {
        put(pending.row, pending.col, reader([data]).rich(true));
        pending = null;
      }
    }
    return { name, rows };
  });
}

const XML = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
  : XML[e.toLowerCase()]));
const texts = (x) => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g)]
  .map((m) => unxml(m[1] || '')).join('');
const colOf = (ref) => [...ref.replace(/\d+$/, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

async function xlsx(bytes) {
  const dec = new TextDecoder();
  const files = new Map((await unzip(bytes)).map((f) => [f.name, dec.decode(f.bytes)]));
  const book = files.get('xl/workbook.xml');
  if (!book) throw refuse('no Excel file (xls or xlsx): the ZIP has no xl/workbook.xml');
  const rels = new Map([...(files.get('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\b[^>]*>/g)]
    .map((m) => [/Id="([^"]+)"/.exec(m[0])?.[1], /Target="([^"]+)"/.exec(m[0])?.[1]]));
  const shared = [...(files.get('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  return [...book.matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const name = unxml(/name="([^"]*)"/.exec(m[0])[1]);
    const target = rels.get(/r:id="([^"]+)"/.exec(m[0])?.[1]) || '';
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = files.get(path) || '';
    const rows = [];
    [...xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].forEach(([, attrs, inner = '']) => {
      const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if (!ref) return;
      const t = /t="([^"]+)"/.exec(attrs)?.[1] || 'n';
      const raw = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value = '';
      if (t === 's') value = shared[Number(raw)] ?? '';
      else if (t === 'inlineStr') value = texts(inner);
      else if (t === 'str' || t === 'e') value = unxml(raw || '');
      else if (t === 'b') value = raw === '1';
      else if (raw !== undefined) value = Number(raw);
      const row = Number(ref.replace(/^[A-Z]+/, '')) - 1;
      const col = colOf(ref);
      while (rows.length <= row) rows.push([]);
      while (rows[row].length < col) rows[row].push('');
      rows[row][col] = value;
    });
    return { name, rows };
  });
}

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** { format: 'xls' or 'xlsx', sheets: [{ name, rows }] }; a cell: a string, number or boolean */
export async function readWorkbook(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b) return { format: 'xlsx', sheets: await xlsx(b) };
  if (b.length < 512 || OLE.some((x, i) => b[i] !== x)) throw refuse('no Excel file (xls or xlsx)');
  let stream;
  try {
    stream = compound(b)(['Workbook', 'Book']);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw damaged('the compound file');
  }
  if (!stream) throw refuse('no Excel file (xls or xlsx): no workbook stream');
  if (stream.length < 8 || stream[4] !== 0x00 || stream[5] !== 0x06) throw refuse('only Excel 97-2003 (BIFF8) and .xlsx are read');
  return { format: 'xls', sheets: biff(stream) };
}

const isEmpty = (row) => !row || row.every((c) => c === '' || c === null || c === undefined);

/** a sheet as a table: the first non-empty row is the header; empty rows are left out */
export function sheetTable(sheet) {
  const rows = sheet.rows.filter((r) => !isEmpty(r));
  const header = (rows[0] || []).map((h) => String(h ?? '').trim());
  const records = rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] === undefined || r[i] === null ? '' : String(r[i])])));
  return { header, records };
}
