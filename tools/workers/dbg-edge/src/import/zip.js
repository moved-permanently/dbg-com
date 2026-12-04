/**
 * A small ZIP reader for the zip-csv connector (order 161), no library: the end record, the
 * central directory, each entry's local header, then its data, stored (method 0) or deflated
 * (method 8, through the runtime's DecompressionStream('deflate-raw'), which Workers and Node
 * have), checked against its CRC-32. About 120 lines and 3 KB, against 25-100 KB for a ZIP
 * library. Since order 202 the structure is read from ranges (zip-ranges.js), and a stored ZIP
 * entry by entry as streams (zipEntries). Not read: ZIP64 (files over 4 GB), encrypted entries,
 * other methods; such a file is refused. Folders are skipped. Limits: ZIP_LIMITS.
 * Tests: test/import-connectors.test.mjs, test/dbg-edge-zip-ranges.test.mjs.
 */
/* eslint-disable no-bitwise -- CRC-32 and the ZIP flag bits are bit operations */
import { ApiError } from '../api/errors.js';
import {
  ZIP_TAIL, ZIP_FILES, zipEnd, zipDirectory, localDataStart,
} from './zip-ranges.js';
import { bytesSource, chunksOf } from './sources.js';

/** at most this many entries and this many bytes unpacked (a ZIP bomb stops there) */
export const ZIP_LIMITS = { files: ZIP_FILES, bytes: 50 * 1024 * 1024 };

/**
 * a stored ZIP read entry by entry (order 202): memory stays small at any size, so the limit is the
 * time to unpack and read it (about 1 GiB of CSV text inside the Worker's CPU limit)
 */
export const STREAM_ZIP_LIMITS = { files: ZIP_FILES, bytes: 1024 * 1024 * 1024 };

const refuse = (message) => new ApiError(400, 'refused', message);

let CRC_TABLE = null;
/** the CRC-32 of bytes; pass the CRC of the bytes before them to go on chunk by chunk */
export function crc32(bytes, previous = 0) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256).map((_, n) => {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
  }
  let c = (previous ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** an entry's bytes as they unpack, chunk by chunk, checked against its size and CRC at the end */
async function* entryChunks(source, entry) {
  const start = localDataStart(await source.read(entry.local, 30), entry);
  if (start + entry.size > source.size) throw refuse(`${entry.name}: the ZIP directory is damaged`);
  let stream = await source.stream(start, entry.size);
  if (entry.method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
  let crc = 0;
  let length = 0;
  const damaged = () => refuse(`${entry.name}: the CRC does not fit (a damaged file)`);
  const chunks = chunksOf(stream);
  for (;;) {
    let next;
    try {
      // eslint-disable-next-line no-await-in-loop
      next = await chunks.next();
    } catch {
      throw refuse(`${entry.name}: the data does not inflate`);
    }
    if (next.done) break;
    crc = crc32(next.value, crc);
    length += next.value.length;
    if (length > entry.unpacked) throw damaged();
    yield next.value;
  }
  if (length !== entry.unpacked || crc !== entry.crc) throw damaged();
}

/**
 * the files of a stored ZIP (order 202), read range by range: its end (ZIP_TAIL bytes at most),
 * its central directory, then per entry its local header and its data as a stream.
 * [{ name, size, unpacked, method, open() }] in directory order, folders left out; open() is an
 * async iterable of the unpacked bytes. Refused (400) when the ZIP is damaged or over the limits.
 */
export async function zipEntries(source, {
  maxBytes = STREAM_ZIP_LIMITS.bytes, files = STREAM_ZIP_LIMITS.files,
} = {}) {
  const tailLength = Math.min(source.size, ZIP_TAIL);
  if (tailLength < 22) throw refuse('the file is not a ZIP (no end of central directory)');
  const tail = await source.read(source.size - tailLength, tailLength);
  const end = zipEnd(tail, source.size, { files });
  const directory = end.length ? await source.read(end.offset, end.length) : new Uint8Array(0);
  return zipDirectory(directory, end.count, { maxBytes }).filter((e) => !e.folder).map((e) => ({
    name: e.name,
    size: e.size,
    unpacked: e.unpacked,
    method: e.method,
    open: () => entryChunks(source, e),
  }));
}

/** the files of a ZIP in memory: [{ name, bytes }] in directory order; refused (400) if damaged */
export async function unzip(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const entries = await zipEntries(bytesSource('zip', b), { maxBytes: ZIP_LIMITS.bytes, files: ZIP_LIMITS.files });
  const files = [];
  for (let i = 0; i < entries.length; i += 1) {
    const parts = [];
    // eslint-disable-next-line no-await-in-loop
    // eslint-disable-next-line no-restricted-syntax, no-await-in-loop -- one entry after the other
    for await (const chunk of entries[i].open()) parts.push(chunk);
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    parts.forEach((p) => { bytes.set(p, at); at += p.length; });
    files.push({ name: entries[i].name, bytes });
  }
  return files;
}
