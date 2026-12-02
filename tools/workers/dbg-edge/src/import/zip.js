/**
 * A small ZIP reader for the zip-csv connector (order 161), no library: the end record, the
 * central directory, each entry's local header, then its data, stored (method 0) or deflated
 * (method 8, through the runtime's DecompressionStream('deflate-raw'), which Workers and Node
 * have), checked against its CRC-32. About 120 lines and 3 KB, against 25-100 KB for a ZIP
 * library. Not read: ZIP64 (files over 4 GB), encrypted entries, other methods; such a file is
 * refused. Folders are skipped. Limits: ZIP_LIMITS. Tests: test/import-connectors.test.mjs.
 */
/* eslint-disable no-bitwise -- CRC-32 and the ZIP flag bits are bit operations */
import { ApiError } from '../api/errors.js';

/** at most this many entries and this many bytes unpacked (a ZIP bomb stops there) */
export const ZIP_LIMITS = { files: 200, bytes: 50 * 1024 * 1024 };

const refuse = (message) => new ApiError(400, 'refused', message);

let CRC_TABLE = null;
function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256).map((_, n) => {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** the files of a ZIP: [{ name, bytes }] in directory order; refused (400) when it is damaged */
export async function unzip(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o) => view.getUint16(o, true);
  const u32 = (o) => view.getUint32(o, true);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i -= 1) {
    if (u32(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw refuse('the file is not a ZIP (no end of central directory)');
  const count = u16(end + 10);
  let at = u32(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw refuse('ZIP64 files are not read');
  if (count > ZIP_LIMITS.files) throw refuse(`the ZIP holds ${count} files, at most ${ZIP_LIMITS.files}`);
  const files = [];
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > b.length || u32(at) !== 0x02014b50) throw refuse('the ZIP directory is damaged');
    const flags = u16(at + 8);
    const method = u16(at + 10);
    const crc = u32(at + 16);
    const size = u32(at + 20);
    const unpacked = u32(at + 24);
    const nameLength = u16(at + 28);
    const skip = nameLength + u16(at + 30) + u16(at + 32);
    const local = u32(at + 42);
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'latin1').decode(b.subarray(at + 46, at + 46 + nameLength));
    at += 46 + skip;
    if (!name.endsWith('/')) {
      if (flags & 1) throw refuse(`${name}: encrypted entries are not read`);
      if (method !== 0 && method !== 8) throw refuse(`${name}: compression method ${method} is not read`);
      total += unpacked;
      if (total > ZIP_LIMITS.bytes) throw refuse(`the ZIP unpacks to more than ${ZIP_LIMITS.bytes} bytes`);
      if (u32(local) !== 0x04034b50) throw refuse(`${name}: the local header is damaged`);
      const start = local + 30 + u16(local + 26) + u16(local + 28);
      const data = b.subarray(start, start + size);
      // eslint-disable-next-line no-await-in-loop
      const bytes = method === 8 ? await inflate(data).catch(() => { throw refuse(`${name}: the data does not inflate`); }) : data;
      if (bytes.length !== unpacked || crc32(bytes) !== crc) throw refuse(`${name}: the CRC does not fit (a damaged file)`);
      files.push({ name, bytes });
    }
  }
  return files;
}
