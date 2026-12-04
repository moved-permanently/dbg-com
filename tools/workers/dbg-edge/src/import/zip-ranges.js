/**
 * A ZIP's structure read from ranges of its bytes (order 202), no I/O: the end record from the
 * file's last ZIP_TAIL bytes, the central directory from its own range, and where an entry's data
 * begins from its 30-byte local header. zip.js reads a ZIP in memory (unzip) and a stored ZIP range
 * by range (zipEntries) with these. Not read, as before: ZIP64, encrypted entries, methods other
 * than stored (0) and deflated (8). Tests: test/dbg-edge-zip-ranges.test.mjs.
 */
/* eslint-disable no-bitwise -- the ZIP flag bits */
import { ApiError } from '../api/errors.js';

/** the end record (22 bytes) and the longest comment behind it */
export const ZIP_TAIL = 22 + 65535;

/** at most this many entries (a directory larger than that is refused before it is read) */
export const ZIP_FILES = 200;

const refuse = (message) => new ApiError(400, 'refused', message);
const viewOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/**
 * the central directory's place: { count, offset, length } from the file's tail (its last
 * ZIP_TAIL bytes, or all of a smaller file) and the file's size
 */
export function zipEnd(tail, size, { files = ZIP_FILES } = {}) {
  const view = viewOf(tail);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw refuse('the file is not a ZIP (no end of central directory)');
  const count = view.getUint16(end + 10, true);
  const length = view.getUint32(end + 12, true);
  const offset = view.getUint32(end + 16, true);
  if (count === 0xffff || offset === 0xffffffff || length === 0xffffffff) throw refuse('ZIP64 files are not read');
  if (count > files) throw refuse(`the ZIP holds ${count} files, at most ${files}`);
  // the directory lies before the end record, inside the file
  const endAt = size - tail.length + end;
  if (offset + length > endAt || offset + length > size) throw refuse('the ZIP directory is damaged');
  return { count, offset, length };
}

/**
 * the entries of a central directory:
 * [{ name, flags, method, crc, size, unpacked, local, folder }];
 * refused when it is damaged, an entry is encrypted or packed otherwise, or the files unpack to
 * more than maxBytes
 */
export function zipDirectory(bytes, count, { maxBytes = Infinity } = {}) {
  const view = viewOf(bytes);
  const entries = [];
  let at = 0;
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw refuse('the ZIP directory is damaged');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const nameLength = view.getUint16(at + 28, true);
    const skip = nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (at + 46 + skip > bytes.length) throw refuse('the ZIP directory is damaged');
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'latin1').decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const entry = {
      name,
      flags,
      method,
      crc: view.getUint32(at + 16, true),
      size: view.getUint32(at + 20, true),
      unpacked: view.getUint32(at + 24, true),
      local: view.getUint32(at + 42, true),
      folder: name.endsWith('/'),
    };
    at += 46 + skip;
    if (!entry.folder) {
      if (flags & 1) throw refuse(`${name}: encrypted entries are not read`);
      if (method !== 0 && method !== 8) throw refuse(`${name}: compression method ${method} is not read`);
      total += entry.unpacked;
      if (total > maxBytes) throw refuse(`the ZIP unpacks to more than ${maxBytes} bytes`);
    }
    entries.push(entry);
  }
  return entries;
}

/**
 * where the entry's data begins: after its local header (30 bytes) with that header's own name
 * and extra field
 */
export function localDataStart(header, entry) {
  const view = viewOf(header);
  if (header.length < 30 || view.getUint32(0, true) !== 0x04034b50) throw refuse(`${entry.name}: the local header is damaged`);
  return entry.local + 30 + view.getUint16(26, true) + view.getUint16(28, true);
}
