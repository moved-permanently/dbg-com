/**
 * The file drop's store (order 202), the rules without I/O: dropped files go into the R2 bucket
 * dbg-import-drops (binding DROPS, EU jurisdiction) and the import reads them from there.
 *
 * Sizes: one request carries at most the zone's request-body limit, 100 MB (goeslive.today is on
 * Cloudflare's Free plan); a larger body is answered 413 with the part-wise route. Part-wise
 * (R2 multipart): parts numbered 1 to 10,000, every part but the last at least 5 MiB and all
 * but the last of one size (R2's rule), each part one request. Excel and PDF files are read whole,
 * so at most 10 MB; CSV and ZIP are read as streams of any size.
 *
 * Keys: drops/<day>/<HHMMSS>-<plan>-<id>/<file name> (UTC), the name kept to safe characters.
 * Retention: deleted as soon as its import finished ok; any other drop is kept for a retry and
 * the bucket's lifecycle rule deletes it 7 days after it was stored (and aborts an unfinished
 * part-wise upload after 1 day). Tests: test/dbg-edge-drop-store.test.mjs.
 */
import { ApiError } from '../api/errors.js';

const MiB = 1024 * 1024;

export const DROP_LIMITS = {
  /** one request (a drop or one part): the zone's request-body limit */
  request: 100_000_000,
  /** R2 multipart: every part but the last */
  partMin: 5 * MiB,
  /** R2 multipart: part numbers 1 to this */
  parts: 10000,
  /** connectors that read a file whole (Excel, PDF) */
  whole: 10 * MiB,
  /** the bucket's lifecycle rule */
  keptDays: 7,
};

const num = (n) => Number(n).toLocaleString('en-US');
const mb = (n) => `${n % MiB === 0 ? n / MiB : n / 1_000_000} MB (${num(n)} bytes)`;

export const PARTS_ROUTE = {
  start: 'POST /api/import/drop/start',
  part: 'PUT /api/import/drop/part?key=<key>&upload=<uploadId>&part=<n>',
  complete: 'POST /api/import/drop/complete?key=<key>&upload=<uploadId>',
  abort: 'POST /api/import/drop/abort?key=<key>&upload=<uploadId>',
  partMin: DROP_LIMITS.partMin,
  partMax: DROP_LIMITS.request,
  parts: DROP_LIMITS.parts,
};

const answer = (status, error, message, extra = {}) => ({
  status, body: { error, message, ...extra },
});

/** a content-length that is no size: 411 when there is none, 400 when it is not a number or 0 */
function lengthAnswer(header, what) {
  if (header === null || header === undefined || header === '') {
    return answer(411, 'length-required', `send ${what}'s size in content-length`);
  }
  if (!/^\d+$/.test(String(header))) return answer(400, 'bad-length', `content-length "${header}" is no size`);
  if (Number(header) === 0) return answer(400, 'empty', `${what === 'the file' ? 'the file' : 'the part'} is empty`);
  return null;
}

/** null when one request may carry the file (content-length), else { status, body } */
export function dropSizeAnswer(header) {
  const bad = lengthAnswer(header, 'the file');
  if (bad) return bad;
  const size = Number(header);
  if (size <= DROP_LIMITS.request) return null;
  return answer(413, 'too-large', `at most ${mb(DROP_LIMITS.request)} in one request; send a larger file `
    + `in parts: ${PARTS_ROUTE.start} (the file name in x-file-name), then ${PARTS_ROUTE.part} for every part `
    + `(at least 5 MiB each but the last, all but the last of one size), then ${PARTS_ROUTE.complete}`, {
    limit: DROP_LIMITS.request, size, parts: PARTS_ROUTE,
  });
}

/** null when the part may be stored (number 1 to 10,000, size within one request) */
export function partCheck(number, header) {
  if (!/^\d+$/.test(String(number ?? '')) || Number(number) < 1 || Number(number) > DROP_LIMITS.parts) {
    return answer(400, 'bad-part', `part "${number ?? ''}": give a part number from 1 to ${num(DROP_LIMITS.parts)}`);
  }
  const bad = lengthAnswer(header, 'the part');
  if (bad) return bad;
  if (Number(header) > DROP_LIMITS.request) {
    return answer(413, 'too-large', `a part is at most ${mb(DROP_LIMITS.request)}; send smaller parts `
      + '(at least 5 MiB each but the last, all but the last of one size)', { limit: DROP_LIMITS.request });
  }
  return null;
}

const badParts = (message) => new ApiError(400, 'bad-parts', message);

/**
 * the stored parts ([{ part, size, etag }], any order) checked before they are put together:
 * { parts (by number), count, size }; refused (400 bad-parts) naming the part
 */
export function partsCheck(list = []) {
  const parts = [...list].sort((a, b) => a.part - b.part);
  if (!parts.length) throw badParts('no part was sent');
  const last = parts[parts.length - 1].part;
  for (let n = 1; n <= last; n += 1) {
    if (parts[n - 1]?.part !== n) throw badParts(`part ${n} is missing (parts 1 to ${last} were sent)`);
  }
  const first = parts[0].size;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const p = parts[i];
    if (p.size < DROP_LIMITS.partMin) {
      throw badParts(`part ${p.part} has ${num(p.size)} bytes; every part but the last needs at least 5 MiB (${num(DROP_LIMITS.partMin)} bytes)`);
    }
    if (p.size !== first) {
      throw badParts(`part ${p.part} has ${num(p.size)} bytes, part 1 has ${num(first)}: every part but the last has the same size`);
    }
  }
  const end = parts[parts.length - 1];
  if (parts.length > 1 && end.size > first) {
    throw badParts(`the last part (${num(end.size)} bytes) is larger than the others (${num(first)})`);
  }
  return { parts, count: parts.length, size: parts.reduce((n, p) => n + p.size, 0) };
}

const randomId = () => {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return [...a].map((b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
};

/** drops/<YYYY-MM-DD>/<HHMMSS>-<plan>-<id>/<name>, UTC; id six of [a-z0-9], random by default */
export function dropKey({
  number, name, at = new Date(), id = randomId(),
}) {
  const iso = new Date(at).toISOString();
  const safe = String(name).replace(/[^A-Za-z0-9._-]/g, '_');
  return `drops/${iso.slice(0, 10)}/${iso.slice(11, 19).replace(/:/g, '')}-${number}-${id}/${safe}`;
}

const KEY = /^drops\/\d{4}-\d{2}-\d{2}\/\d{6}-\d{1,6}-[a-z0-9]{6}\/[A-Za-z0-9._-]+$/;

/** whether a key is one dropKey made (the routes take no other) */
export const isDropKey = (key) => typeof key === 'string' && KEY.test(key) && !key.includes('..');

/** what happens to a stored drop after its import: deleted when it finished ok, else kept */
export function retention({ ok, at, days = DROP_LIMITS.keptDays }) {
  if (ok === true) return { keep: false, state: 'deleted', keptUntil: null };
  return { keep: true, state: 'kept', keptUntil: new Date(Date.parse(at) + days * 86400000).toISOString() };
}

const WHOLE = ['xls', 'pdf-as-is'];

/** a refusal when the plan's connector reads files whole and this one is too large, else null */
export function wholeReadRefusal(connector, size) {
  if (!WHOLE.includes(connector) || size <= DROP_LIMITS.whole) return null;
  return `the connector ${connector} reads a file whole: at most ${mb(DROP_LIMITS.whole)}, this one has ${num(size)}`;
}
