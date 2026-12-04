import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 as nodeCrc32 } from 'node:zlib';
import {
  ZIP_TAIL, zipEnd, zipDirectory, localDataStart,
} from '../tools/workers/dbg-edge/src/import/zip-ranges.js';
import { crc32, zipEntries, STREAM_ZIP_LIMITS } from '../tools/workers/dbg-edge/src/import/zip.js';
import { bytesSource } from '../tools/workers/dbg-edge/src/import/sources.js';

// order 202: a stored ZIP is read in parts: the end of the file (the end record, ZIP_TAIL bytes at
// most), then the central directory as one range, then per entry its local header and its data,
// inflated as a stream and checked against its CRC-32. The whole file is never in memory.
// Invented rows only (Testdaten).
const refusedWith = (re) => (e) => e.status === 400 && e.code === 'refused' && re.test(e.message);

/** an invented ZIP; a local header may carry an extra field the directory does not have */
function zip(files, { comment = '' } = {}) {
  const parts = [];
  const central = [];
  let offset = 0;
  files.forEach(({
    name, text = '', method = 8, flags = 0x800, localExtra = 0, crc = null,
  }) => {
    const data = Buffer.from(text, 'utf8');
    const body = method === 8 ? deflateRawSync(data) : data;
    const n = Buffer.from(name, 'utf8');
    const sum = crc ?? nodeCrc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8); local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
    local.writeUInt16LE(localExtra, 28);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(20, 6); head.writeUInt16LE(flags, 8);
    head.writeUInt16LE(method, 10); head.writeUInt32LE(sum, 16); head.writeUInt32LE(body.length, 20);
    head.writeUInt32LE(data.length, 24); head.writeUInt16LE(n.length, 28); head.writeUInt32LE(offset, 42);
    parts.push(local, n, Buffer.alloc(localExtra, 0x41), body);
    central.push(head, n);
    offset += 30 + n.length + localExtra + body.length;
  });
  const cd = Buffer.concat(central);
  const c = Buffer.from(comment, 'latin1');
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(c.length, 20);
  return new Uint8Array(Buffer.concat([...parts, cd, end, c]));
}
const tailOf = (b) => b.subarray(Math.max(0, b.length - ZIP_TAIL));

test('zipEnd: the central directory\'s place from the end of the file (also behind a comment)', () => {
  const b = zip([{ name: 'a.csv', text: 'A;B\n1;2\n' }, { name: 'b.csv', text: 'A;B\n3;4\n' }], { comment: 'Testdaten' });
  const end = zipEnd(tailOf(b), b.length);
  assert.equal(end.count, 2);
  assert.equal(b[end.offset], 0x50, 'the directory starts with its signature');
  assert.equal(end.offset + end.length + 22 + 9, b.length);
  assert.equal(ZIP_TAIL, 22 + 65535);
});

test('zipEnd: refusals (no ZIP, ZIP64, too many entries, a directory outside the file)', () => {
  assert.throws(() => zipEnd(new TextEncoder().encode('no zip at all'), 13), refusedWith(/not a ZIP \(no end of central directory\)/));
  const b = zip([{ name: 'a.csv', text: 'x' }]);
  const z64 = b.slice();
  z64.set([0xff, 0xff], z64.length - 22 + 10);
  assert.throws(() => zipEnd(z64, z64.length), refusedWith(/ZIP64 files are not read/));
  const many = b.slice();
  new DataView(many.buffer).setUint16(many.length - 22 + 10, STREAM_ZIP_LIMITS.files + 1, true);
  assert.throws(() => zipEnd(many, many.length), refusedWith(/holds 201 files, at most 200/));
  // the tail of a larger file: its directory offset must lie inside the file
  assert.throws(() => zipEnd(b, b.length - 1), refusedWith(/ZIP directory is damaged/));
});

test('zipDirectory: the entries with their sizes, CRC and local header; folders marked', () => {
  const b = zip([
    { name: 'teil-1.csv', text: 'A;B\n1;2\n' },
    { name: 'dir/', method: 0 },
    { name: 'dir/teil-2.csv', text: 'A;B\n3;4\n', method: 0 },
  ]);
  const end = zipEnd(tailOf(b), b.length);
  const list = zipDirectory(b.subarray(end.offset, end.offset + end.length), end.count);
  assert.deepEqual(list.map((e) => [e.name, e.method, e.folder, e.unpacked]), [
    ['teil-1.csv', 8, false, 8], ['dir/', 0, true, 0], ['dir/teil-2.csv', 0, false, 8],
  ]);
  assert.equal(list[0].local, 0);
  assert.equal(list[0].crc, nodeCrc32(Buffer.from('A;B\n1;2\n')));
  assert.equal(list[2].size, 8);
});

test('zipDirectory: refusals (damaged, encrypted, another method, more unpacked than the limit)', () => {
  const dir = (files) => {
    const b = zip(files);
    const end = zipEnd(tailOf(b), b.length);
    return [b.subarray(end.offset, end.offset + end.length), end.count];
  };
  const [cd, n] = dir([{ name: 'a.csv', text: 'x' }]);
  assert.throws(() => zipDirectory(cd.subarray(1), n), refusedWith(/ZIP directory is damaged/));
  assert.throws(() => zipDirectory(...dir([{ name: 'a.csv', text: 'x', flags: 0x801 }])), refusedWith(/a\.csv: encrypted entries are not read/));
  assert.throws(() => zipDirectory(...dir([{ name: 'a.csv', text: 'x', method: 12 }])), refusedWith(/a\.csv: compression method 12 is not read/));
  assert.throws(() => zipDirectory(...dir([{ name: 'a.csv', text: 'x'.repeat(100) }]), { maxBytes: 99 }), refusedWith(/unpacks to more than 99 bytes/));
});

test('localDataStart: the data begins after the local header\'s own name and extra field', () => {
  const b = zip([{ name: 'a.csv', text: 'A\n1\n', method: 0 }, { name: 'b.csv', text: 'B\n2\n', method: 0, localExtra: 7 }]);
  const end = zipEnd(tailOf(b), b.length);
  const [a, e] = zipDirectory(b.subarray(end.offset, end.offset + end.length), end.count);
  assert.equal(localDataStart(b.subarray(a.local, a.local + 30), a), 30 + 5);
  const start = localDataStart(b.subarray(e.local, e.local + 30), e);
  assert.equal(start, e.local + 30 + 5 + 7);
  assert.equal(new TextDecoder().decode(b.subarray(start, start + e.size)), 'B\n2\n');
  assert.throws(() => localDataStart(b.subarray(1, 31), a), refusedWith(/a\.csv: the local header is damaged/));
});

test('crc32: chunk by chunk as of the whole', () => {
  const data = new TextEncoder().encode('Testdaten;1;2;3\n'.repeat(1000));
  assert.equal(crc32(data), nodeCrc32(Buffer.from(data)));
  let c = 0;
  for (let i = 0; i < data.length; i += 777) c = crc32(data.subarray(i, i + 777), c);
  assert.equal(c, crc32(data));
});

/** a source that records which ranges were read */
function counted(bytes) {
  const src = bytesSource('t.zip', bytes, { chunk: 1000 });
  const reads = [];
  return {
    reads,
    source: {
      ...src,
      read: (offset, length) => { reads.push(['read', offset, length]); return src.read(offset, length); },
      stream: (offset, length) => { reads.push(['stream', offset, length]); return src.stream(offset, length); },
    },
  };
}
async function textOf(entry) {
  const chunks = [];
  for await (const c of await entry.open()) chunks.push(c);
  return new TextDecoder().decode(Buffer.concat(chunks));
}

test('zipEntries: the end, the directory, then each entry\'s header and data as ranges; never the whole file', async () => {
  const big = 'NAME;WERT\n'.concat(Array.from({ length: 4000 }, (_, i) => `Testdaten ${i};${i * 7}\n`).join(''));
  const b = zip([{ name: 'a.csv', text: big }, { name: 'b.csv', text: 'NAME;WERT\nZwei;2\n', method: 0 }], { comment: 'x' });
  const { source, reads } = counted(b);
  const entries = await zipEntries(source);
  assert.deepEqual(entries.map((e) => e.name), ['a.csv', 'b.csv']);
  assert.equal(await textOf(entries[0]), big);
  assert.equal(await textOf(entries[1]), 'NAME;WERT\nZwei;2\n');
  const end = zipEnd(tailOf(b), b.length);
  assert.deepEqual(reads.slice(0, 2), [['read', 0, b.length], ['read', end.offset, end.length]], 'a small file: its tail is the whole file');
  assert.deepEqual(reads.slice(2).map((r) => r[0]), ['read', 'stream', 'read', 'stream']);
  assert.ok(reads.slice(2).every(([, , length]) => length < b.length));
});

test('zipEntries: a CRC that does not fit or data that does not inflate refuses the entry', async () => {
  const bad = await zipEntries(bytesSource('t.zip', zip([{ name: 'a.csv', text: 'A\n1\n', crc: 1 }])));
  await assert.rejects(textOf(bad[0]), refusedWith(/a\.csv: the CRC does not fit \(a damaged file\)/));
  const b = zip([{ name: 'a.csv', text: Array.from({ length: 2000 }, (_, i) => `Testdaten ${(i * 7919) % 10007}`).join('\n') }]);
  const broken = b.slice();
  broken.fill(0xff, 40, 200);
  const entries = await zipEntries(bytesSource('t.zip', broken));
  await assert.rejects(textOf(entries[0]), refusedWith(/a\.csv: (the data does not inflate|the CRC does not fit)/));
});
