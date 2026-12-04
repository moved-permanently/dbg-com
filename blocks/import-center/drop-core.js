/**
 * import-center file drop core, no DOM (order 161): the request for POST /api/import/drop (the
 * file as the body, its name in x-file-name), the answer read like the other imports, and the
 * line that says which plan and connector took the file. The Worker routes the file by the plan
 * number in its name (HHMMSS_<plan number>_<name>.<ext>) and refuses it whole for one bad row.
 * Since order 202 a file over one request's limit (100 MB) goes part-wise: start, parts of
 * 64 MiB, complete (or abort when a part is refused); a failed drop is kept for a retry for 7 days.
 * Unit tests: test/import-drop.test.mjs.
 */
import { callJson, sizeText } from './import-core.js';
import { countText } from '../../scripts/counts.js';

const ENCODINGS = { 'utf-8': 'UTF-8', 'utf-8-bom': 'UTF-8 with BOM', 'windows-1252': 'Windows-1252' };
// counts with the monitor's (English) thousands separator (scripts/counts.js, order 168b)
const num = { format: (n) => countText(n, 'en') };
const plural = (n, one, many) => `${num.format(n)} ${n === 1 ? one : many}`;

/** { url, init } for the file */
export function dropRequest(file) {
  return {
    url: '/api/import/drop',
    init: {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-file-name': encodeURIComponent(file.name), 'content-type': 'application/octet-stream', accept: 'application/json' },
      body: file,
    },
  };
}

const defaultFetch = (...args) => window.fetch(...args);

/** one request carries at most this much (the zone's request-body limit) */
export const DROP_REQUEST_MAX = 100_000_000;
/** the parts of a larger file (R2: every part but the last at least 5 MiB, all of one size) */
export const PART_SIZE = 64 * 1024 * 1024;

/** 'single' for one request, 'parts' for the part-wise route */
export const dropRoute = (size, requestMax = DROP_REQUEST_MAX) => (size <= requestMax ? 'single' : 'parts');

/** the parts of a file: [{ part, offset, length }], numbered from 1, the last the rest */
export function partsFor(size, partSize = PART_SIZE) {
  const parts = [];
  for (let offset = 0, part = 1; offset < size; offset += partSize, part += 1) {
    parts.push({ part, offset, length: Math.min(partSize, size - offset) });
  }
  return parts;
}

const JSON_HEADERS = { accept: 'application/json' };

/** a run's answer as the drop reads it: { ok, result?, error? } (a refused file keeps its steps) */
function readRun(r) {
  if (r.ok) return { ok: Boolean(r.body.ok), result: r.body };
  const result = r.body && Array.isArray(r.body.steps) ? r.body : undefined;
  const message = r.body?.message || r.error?.message;
  return { ok: false, result, error: { ...r.error, message } };
}

const failed = (r) => ({
  ok: false, error: { ...r.error, message: r.body?.message || r.error?.message },
});

/** the part-wise route (order 202): start, every part, complete; a refused part aborts it */
async function runParts(file, {
  fetchFn, partSize, onProgress = () => {},
}) {
  const start = await callJson('/api/import/drop/start', {
    method: 'POST',
    credentials: 'include',
    headers: { ...JSON_HEADERS, 'x-file-name': encodeURIComponent(file.name), 'x-file-size': String(file.size) },
  }, fetchFn);
  if (!start.ok) return failed(start);
  const q = `key=${encodeURIComponent(start.body.key)}&upload=${encodeURIComponent(start.body.uploadId)}`;
  const parts = partsFor(file.size, partSize);
  for (let i = 0; i < parts.length; i += 1) {
    const { part, offset, length } = parts[i];
    onProgress({ part, parts: parts.length });
    // eslint-disable-next-line no-await-in-loop
    const sent = await callJson(`/api/import/drop/part?${q}&part=${part}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { ...JSON_HEADERS, 'content-type': 'application/octet-stream' },
      body: file.slice(offset, offset + length),
    }, fetchFn);
    if (!sent.ok) {
      // eslint-disable-next-line no-await-in-loop
      await callJson(`/api/import/drop/abort?${q}`, { method: 'POST', credentials: 'include', headers: JSON_HEADERS }, fetchFn);
      return failed(sent);
    }
  }
  return readRun(await callJson(`/api/import/drop/complete?${q}`, { method: 'POST', credentials: 'include', headers: JSON_HEADERS }, fetchFn));
}

/**
 * { ok, result?, error? }: a refused file keeps its steps in result. A file over requestMax goes
 * part-wise (onProgress({ part, parts }) before each part).
 */
export async function runDrop(file, {
  fetchFn = defaultFetch, requestMax = DROP_REQUEST_MAX, partSize = PART_SIZE, onProgress,
} = {}) {
  if (dropRoute(file.size, requestMax) === 'parts') {
    return runParts(file, { fetchFn, partSize, onProgress });
  }
  const req = dropRequest(file);
  return readRun(await callJson(req.url, req.init, fetchFn));
}

/** a kept drop imported again from its stored copy (POST /api/import/drop/retry) */
export async function runRetry(key, { fetchFn = defaultFetch } = {}) {
  return readRun(await callJson(`/api/import/drop/retry?key=${encodeURIComponent(key)}`, {
    method: 'POST', credentials: 'include', headers: JSON_HEADERS,
  }, fetchFn));
}

/** how long a failed drop is kept (the answer's stored), or that it was deleted; '' without one */
export function keptText(stored, { locale = 'en-GB', timeZone } = {}) {
  if (!stored) return '';
  if (!stored.kept) return 'The stored file was deleted after the import.';
  const until = new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone,
  }).format(new Date(stored.keptUntil));
  return `The file is kept for a retry until ${until} (${stored.keptDays || 7} days), then deleted.`;
}

/**
 * "Plan 9900 (name) · connector csv · 1 file, 2 records · Windows-1252, separator ; · 2 rows
 * checked"
 */
export function dropSummary(result = {}) {
  const read = (result.steps || []).find((s) => s.step === 'read');
  const source = (result.steps || []).find((s) => s.step === 'source');
  const parts = [`Plan ${result.number} (${result.plan})`];
  // order 202: the file's size, and its parts when it came part-wise
  if (Number.isFinite(source?.bytes)) parts.push(sizeText(source.bytes, source.parts));
  parts.push(`connector ${result.connector}`);
  if (read) {
    parts.push(`${plural(read.files || 0, 'file', 'files')}, ${plural(read.records || 0, 'record', 'records')}`);
    if (read.encoding) parts.push(`${ENCODINGS[read.encoding] || read.encoding}, separator ${read.delimiter === '\t' ? 'tab' : read.delimiter}`);
  }
  if (result.summary?.checked !== undefined) parts.push(`${num.format(result.summary.checked)} rows checked`);
  return parts.join(' · ');
}
