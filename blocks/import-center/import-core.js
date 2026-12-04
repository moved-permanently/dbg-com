/**
 * import-center core, no DOM: requests to the feed import (docs/api/README.md, "Feed import"),
 * the step timeline, error mapping and the rows of the recent-imports table.
 * The import needs the sign-in cookie of the status pages, which exists only on the group brand
 * host, so every call is relative and same-origin with credentials (not fetchApi()).
 * Unit tests: test/import-center.test.mjs, test/import-center-index.test.mjs.
 */

export const HOST = 'deutsche-boerse.goeslive.today';
export const PAGE = '/migration-status/import-center';
export const SIGN_IN = `/_dbg-auth/login?return=${PAGE}`;
export const FEEDS = {
  eqs: { label: 'Announcement (EQS)', type: 'application/json' },
  figures: { label: 'Monthly figures', type: 'text/csv' },
  instruments: { label: 'Instruments (CSV)', type: 'text/csv' },
};
/** after an import: check the query index every 3 s, for about 2.5 minutes */
export const INDEX_POLL_MS = 3000;
export const INDEX_MAX_MS = 150000;
const STEP_LABELS = {
  source: 'Source',
  parse: 'Parse',
  render: 'Render',
  compare: 'Compare',
  store: 'Store',
  preview: 'Preview',
  publish: 'Publish',
  verify: 'Verify',
};
/** feeds that appear only in the recent imports (no panel of their own) */
const RUN_FEEDS = { xetra: 'Xetra list (plan)' };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** true on the group brand host, where the sign-in session lives */
export const isImportHost = (hostname) => String(hostname || '').toLowerCase() === HOST;

/** this month in Frankfurt, YYYY-MM */
export function defaultMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' })
    .formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}`;
}

/** { url, init } for POST /api/import/{feed}; throws on an unknown feed or a bad month */
export function importRequest(feed, body, month) {
  if (!FEEDS[feed]) throw new Error(`unknown feed: ${feed}`);
  let url = `/api/import/${feed}`;
  if (feed === 'figures') {
    if (!MONTH.test(month || '')) throw new Error('The month must look like 2026-11.');
    url += `?month=${month}`;
  }
  return {
    url,
    init: {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': FEEDS[feed].type, accept: 'application/json' },
      body: body || '',
    },
  };
}

/** "5.9 s" */
export const seconds = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} s` : '–');

const failedStatus = (s) => Boolean(s.status) && (s.status < 200 || s.status > 299);

/** "0.4 s" below 10 s, "35 s", "1 min 12 s" */
export function duration(ms) {
  if (!Number.isFinite(ms)) return '–';
  if (ms < 10000) return seconds(ms);
  const total = Math.round(ms / 1000);
  return total < 60 ? `${total} s` : `${Math.floor(total / 60)} min ${total % 60} s`;
}

export const waitingLabel = (ms) => `Waiting for the search index … ${duration(ms)}`;
export const searchableLabel = (ms) => `Searchable after ${duration(ms)}`;

/** the site search for a page title (the site-search block reads ?q=) */
export const siteSearchUrl = (title) => `https://${HOST}/dbg-de/suche?${
  new URLSearchParams({ q: title || '' })}`;

/** the product search for an ISIN */
export const productSearchUrl = (isin) => `https://${HOST}/dbg-de/produktsuche?${
  new URLSearchParams({ q: isin || '' })}`;

/** "3 instruments searchable after 0.4 s" */
export function instrumentSummary(result = {}) {
  const n = Number(result.count) || 0;
  return `${n} instrument${n === 1 ? '' : 's'} searchable after ${duration(result.totalMs)}`;
}

/** the raw fields of a CSV line, quotes kept, split at commas outside quotes */
function rawFields(line) {
  const fields = [];
  let current = '';
  let quoted = false;
  [...line].forEach((ch) => {
    if (ch === '"') quoted = !quoted;
    if (ch === ',' && !quoted) {
      fields.push(current);
      current = '';
    } else current += ch;
  });
  fields.push(current);
  return fields;
}

/** the CSV with one wrong ISIN check digit in its last row (unchanged without an isin column) */
export function faultyCsv(csv = '') {
  const lines = String(csv).split('\n');
  const col = rawFields(lines[0] || '').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase()).indexOf('isin');
  let last = lines.length - 1;
  while (last > 0 && !lines[last].trim()) last -= 1;
  if (col < 0 || last < 1) return csv;
  const fields = rawFields(lines[last]);
  const isin = fields[col] || '';
  const m = /(\d)("?)\s*$/.exec(isin);
  if (!m) return csv;
  fields[col] = `${isin.slice(0, m.index)}${(Number(m[1]) + 1) % 10}${isin.slice(m.index + 1)}`;
  lines[last] = fields.join(',');
  return lines.join('\n');
}

/** the steps as timeline entries: { step, label, ms, pct, status, failed } */
export function timeline(steps = []) {
  const list = Array.isArray(steps) ? steps : [];
  const sum = list.reduce((a, s) => a + (Number(s.ms) || 0), 0) || 1;
  return list.map((s) => ({
    step: s.step,
    label: STEP_LABELS[s.step] || String(s.step || ''),
    ms: Number(s.ms) || 0,
    pct: ((Number(s.ms) || 0) / sum) * 100,
    status: s.status,
    failed: failedStatus(s),
  }));
}

/** what to show for a failed answer: { kind, message, href?, step?, status? } */
export function errorView(status, body = {}) {
  const b = body && typeof body === 'object' ? body : {};
  if (status === 401) return { kind: 'signin', message: 'Sign in to import.', href: SIGN_IN };
  if (status === 400) return { kind: 'input', message: b.message || 'The feed item is not valid.' };
  if (status === 503) return { kind: 'unavailable', message: 'The import is not set up.' };
  if (!status) return { kind: 'network', message: 'The import service could not be reached.' };
  if (status === 502) {
    const steps = Array.isArray(b.steps) ? b.steps : [];
    const failed = [...steps].reverse().find(failedStatus);
    if (failed) {
      const label = STEP_LABELS[failed.step] || failed.step;
      return {
        kind: 'step', step: failed.step, status: failed.status, message: `${label} failed with status ${failed.status}.`,
      };
    }
    return { kind: 'other', message: b.message || 'An upstream step failed (502).' };
  }
  return { kind: 'other', message: `Import failed (${status}): ${b.message || b.error || 'no details'}` };
}

/** { url, init } for GET /api/import/indexed?path= */
export function indexedRequest(path, signal) {
  return {
    url: `/api/import/indexed?${new URLSearchParams({ path: path || '' })}`,
    init: { credentials: 'include', headers: { accept: 'application/json' }, signal },
  };
}

/** what to do with one answer of the indexed check: done, wait, stop (error) or timeout */
export function pollDecision({ elapsedMs = 0, status = 0, body } = {}) {
  if (status === 200 && body?.indexed) {
    return { action: 'done', afterMs: Number.isFinite(body.indexedAfterMs) ? body.indexedAfterMs : elapsedMs };
  }
  if (status === 401) return { action: 'stop', error: errorView(401) };
  if (status === 400 || status === 404) {
    return { action: 'stop', error: { kind: 'other', message: body?.message || 'No published import has this path.' } };
  }
  if (elapsedMs + INDEX_POLL_MS >= INDEX_MAX_MS) return { action: 'timeout' };
  return { action: 'wait', waitMs: INDEX_POLL_MS };
}

function pageUrl(item) {
  if (/^https:\/\//i.test(item.url || '')) return item.url;
  return item.path ? `https://${HOST}${item.path}` : '';
}

/** rows of the recent-imports table */
/**
 * a dropped file's size as the monitor shows it (order 202): "150,000,000 bytes in 3 parts"
 */
export function sizeText(size, parts = null) {
  if (!Number.isFinite(size)) return '';
  const bytes = `${Number(size).toLocaleString('en-US')} bytes`;
  return parts > 1 ? `${bytes} in ${parts} parts` : bytes;
}

export function runRows(items = [], { locale = 'en-GB', timeZone } = {}) {
  const fmt = new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone,
  });
  return (items || []).map((item) => {
    const at = item.at ? new Date(item.at) : null;
    return {
      time: at && !Number.isNaN(at.getTime()) ? fmt.format(at) : '',
      feed: FEEDS[item.feed]?.label || RUN_FEEDS[item.feed] || item.feed || '',
      title: item.title || item.path || '',
      href: pageUrl(item),
      total: seconds(item.totalMs),
      searchable: Number.isFinite(item.indexedMs) ? duration(item.indexedMs) : '',
      ok: Boolean(item.ok),
      by: item.by || '',
      // order 202: a dropped file's size, and its key while a failed drop is kept for a retry
      ...(item.drop ? {
        size: sizeText(item.drop.size, item.drop.parts),
        retryKey: item.drop.state === 'kept' ? item.drop.key : null,
      } : {}),
    };
  });
}

/** a JSON request: { ok, status, body, error } (also for the plans, ./plans-core.js) */
export async function callJson(url, init, fetchFn) {
  let resp;
  try {
    resp = await fetchFn(url, init);
  } catch (e) {
    return { ok: false, status: 0, error: errorView(0) };
  }
  const body = await resp.json().catch(() => null);
  if (resp.ok && body) return { ok: true, status: resp.status, body };
  const error = errorView(resp.ok ? 500 : resp.status, body);
  return {
    ok: false, status: resp.status, body, error,
  };
}

const defaultFetch = (...args) => window.fetch(...args);

/** POST an item; { ok, result?, error? } (a 502 keeps its steps in result) */
export async function runImport(feed, body, { month, fetchFn = defaultFetch } = {}) {
  let req;
  try {
    req = importRequest(feed, body, month);
  } catch (e) {
    return { ok: false, error: { kind: 'input', message: e.message } };
  }
  const r = await callJson(req.url, req.init, fetchFn);
  const result = r.body && Array.isArray(r.body.steps) ? r.body : undefined;
  if (r.ok) return { ok: Boolean(r.body.ok), result: r.body };
  return { ok: false, result, error: r.error };
}

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * after an import, poll GET /api/import/indexed every 3 s (the first check after 3 s) until the
 * query index lists the page, about 2.5 minutes pass, or the signal aborts.
 * { state: 'indexed', afterMs } | { state: 'timeout', waitedMs } | { state: 'error', error }
 * | { state: 'aborted' }; onPoll(ms waited) after each check.
 */
export async function waitForIndex(path, {
  fetchFn = defaultFetch, now = Date.now, sleep = pause, signal, onPoll,
} = {}) {
  const start = now();
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    await sleep(INDEX_POLL_MS, signal);
    if (signal?.aborted) return { state: 'aborted' };
    const req = indexedRequest(path, signal);
    // eslint-disable-next-line no-await-in-loop
    const r = await callJson(req.url, req.init, fetchFn);
    if (signal?.aborted) return { state: 'aborted' };
    const elapsedMs = now() - start;
    onPoll?.(elapsedMs);
    const d = pollDecision({ elapsedMs, status: r.status, body: r.body });
    if (d.action === 'done') return { state: 'indexed', afterMs: d.afterMs };
    if (d.action === 'stop') return { state: 'error', error: d.error };
    if (d.action === 'timeout') return { state: 'timeout', waitedMs: elapsedMs };
  }
}

/** GET /api/import/runs; { items } or { error } */
export async function loadRuns({ fetchFn = defaultFetch } = {}) {
  const r = await callJson('/api/import/runs', { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { items: r.body.items || [] } : { error: r.error };
}

/** GET /api/import/sample/{feed}; { body, contentType } or { error } */
export async function loadSample(feed, { fetchFn = defaultFetch } = {}) {
  const r = await callJson(`/api/import/sample/${feed}`, { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { body: r.body.body || '', contentType: r.body.contentType } : { error: r.error };
}
