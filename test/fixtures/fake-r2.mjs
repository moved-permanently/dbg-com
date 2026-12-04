/**
 * An R2 bucket in memory for the drop tests (order 202): put (a stream or bytes, with its length),
 * get with a range, head, delete, and multipart uploads with R2's part rules (every part but the
 * last at least 5 MiB and all but the last of one size; checked at complete). Counts the reads so
 * a test can say a file was read in ranges.
 */
const readAll = async (value) => {
  if (value instanceof Uint8Array) return value;
  if (typeof value === 'string') return new TextEncoder().encode(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(await new Response(value).arrayBuffer());
};

function objectOf(key, bytes, meta = {}) {
  return {
    key,
    size: bytes.length,
    ...meta,
    body: new Blob([bytes]).stream(),
    arrayBuffer: async () => bytes.slice().buffer,
  };
}

export function fakeR2({ partMin = 5 * 1024 * 1024 } = {}) {
  const objects = new Map();
  const uploads = new Map();
  const reads = [];
  let n = 0;
  return {
    objects,
    uploads,
    reads,
    async put(key, value, meta = {}) {
      objects.set(key, { bytes: await readAll(value), meta });
      return { key };
    },
    async get(key, { range } = {}) {
      const o = objects.get(key);
      if (!o) return null;
      const offset = range?.offset ?? 0;
      const length = range?.length ?? o.bytes.length - offset;
      reads.push([key, offset, length]);
      return objectOf(key, o.bytes.subarray(offset, offset + length), o.meta);
    },
    async head(key) {
      const o = objects.get(key);
      return o ? { key, size: o.bytes.length } : null;
    },
    async delete(key) {
      objects.delete(key);
    },
    async createMultipartUpload(key, meta = {}) {
      n += 1;
      const uploadId = `upload-${n}`;
      uploads.set(uploadId, { key, meta, parts: new Map() });
      return { key, uploadId };
    },
    resumeMultipartUpload(key, uploadId) {
      const u = uploads.get(uploadId);
      return {
        key,
        uploadId,
        async uploadPart(partNumber, value) {
          if (!u) throw new Error('no such upload');
          const bytes = await readAll(value);
          const etag = `etag-${partNumber}-${bytes.length}`;
          u.parts.set(partNumber, { bytes, etag });
          return { partNumber, etag };
        },
        async complete(parts) {
          const list = parts.map((p) => u.parts.get(p.partNumber));
          list.slice(0, -1).forEach((p) => {
            if (p.bytes.length < partMin || p.bytes.length !== list[0].bytes.length) throw new Error('R2: parts of other sizes');
          });
          const size = list.reduce((s, p) => s + p.bytes.length, 0);
          const all = new Uint8Array(size);
          let at = 0;
          list.forEach((p) => { all.set(p.bytes, at); at += p.bytes.length; });
          objects.set(key, { bytes: all, meta: u.meta });
          uploads.delete(uploadId);
          return { key, size };
        },
        async abort() {
          uploads.delete(uploadId);
        },
      };
    },
  };
}

export default fakeR2;
