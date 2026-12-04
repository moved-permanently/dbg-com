/**
 * A plan's file as connectors read it (order 202): { name, size, read(offset, length),
 * stream(offset, length) }. read answers the bytes of a range (Uint8Array), stream the range as a
 * ReadableStream of Uint8Array chunks. A dropped file is stored in R2 (r2Source: range reads of
 * the stored object); a file fetched from a URL, or one in a test, is in memory (bytesSource).
 * Connectors that read a file whole (Excel, PDF) get its bytes; CSV and ZIP read ranges and
 * streams, so a large file is never in memory. Tests: test/dbg-edge-zip-ranges.test.mjs,
 * test/dbg-edge-csv-stream.test.mjs.
 */

/** a stream of the bytes in chunks of `chunk` bytes */
function chunked(bytes, chunk) {
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(at, at + chunk));
      at += chunk;
    },
  });
}

/** a file in memory (chunk: the stream's chunk size, 64 KiB as R2's) */
export function bytesSource(name, input, { chunk = 65536 } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  return {
    name,
    size: bytes.length,
    read: async (offset = 0, length = bytes.length - offset) => bytes
      .subarray(offset, offset + length),
    stream: async (offset = 0, length = bytes.length - offset) => chunked(bytes
      .subarray(offset, offset + length), chunk),
  };
}

/** a stored drop in R2 (binding DROPS): range reads of the object at key */
export function r2Source(bucket, key, name, size) {
  const range = async (offset, length) => {
    if (length <= 0) return null;
    const object = await bucket.get(key, { range: { offset, length } });
    if (!object) throw new Error(`the stored file ${key} is gone`);
    return object;
  };
  return {
    name,
    size,
    key,
    read: async (offset = 0, length = size - offset) => {
      const object = await range(offset, length);
      return object ? new Uint8Array(await object.arrayBuffer()) : new Uint8Array(0);
    },
    stream: async (offset = 0, length = size - offset) => {
      const object = await range(offset, length);
      return object ? object.body : chunked(new Uint8Array(0), 1);
    },
  };
}

/** every chunk of a stream (an async iterable that also releases the stream when left early) */
export async function* chunksOf(stream) {
  const reader = stream.getReader();
  let finished = false;
  try {
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        return;
      }
      yield value;
    }
  } finally {
    // left early (a refusal): the rest is not read
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
