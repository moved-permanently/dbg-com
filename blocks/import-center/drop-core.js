/**
 * import-center file drop core, no DOM (order 161): the request for POST /api/import/drop (the
 * file as the body, its name in x-file-name), the answer read like the other imports, and the
 * line that says which plan and connector took the file. The Worker routes the file by the plan
 * number in its name (HHMMSS_<plan number>_<name>.<ext>) and refuses it whole for one bad row.
 * Unit tests: test/import-drop.test.mjs.
 */
import { callJson } from './import-core.js';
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

/** { ok, result?, error? }: a refused file keeps its steps in result */
export async function runDrop(file, { fetchFn = defaultFetch } = {}) {
  const req = dropRequest(file);
  const r = await callJson(req.url, req.init, fetchFn);
  if (r.ok) return { ok: Boolean(r.body.ok), result: r.body };
  const result = r.body && Array.isArray(r.body.steps) ? r.body : undefined;
  const message = r.body?.message || r.error?.message;
  return { ok: false, result, error: { ...r.error, message } };
}

/**
 * "Plan 9900 (name) · connector csv · 1 file, 2 records · Windows-1252, separator ; · 2 rows
 * checked"
 */
export function dropSummary(result = {}) {
  const read = (result.steps || []).find((s) => s.step === 'read');
  const parts = [`Plan ${result.number} (${result.plan})`, `connector ${result.connector}`];
  if (read) {
    parts.push(`${plural(read.files || 0, 'file', 'files')}, ${plural(read.records || 0, 'record', 'records')}`);
    if (read.encoding) parts.push(`${ENCODINGS[read.encoding] || read.encoding}, separator ${read.delimiter === '\t' ? 'tab' : read.delimiter}`);
  }
  if (result.summary?.checked !== undefined) parts.push(`${num.format(result.summary.checked)} rows checked`);
  return parts.join(' · ');
}
