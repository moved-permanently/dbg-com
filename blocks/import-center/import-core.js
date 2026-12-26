/**
 * import-center core, no DOM: the step timeline of an import (docs/api/README.md, "Feed import"),
 * error mapping and the rows of the recent-imports table.
 * The import needs the sign-in cookie of the status pages, which exists only on the group brand
 * host, so every call is relative and same-origin with credentials (not fetchApi()).
 * Unit tests: test/import-center.test.mjs.
 */

export const HOST = 'deutsche-boerse.goeslive.today';
export const PAGE = '/migration-status/import-center';
export const SIGN_IN = `/_dbg-auth/login?return=${PAGE}`;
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
/** the feeds' names in the recent imports */
const RUN_FEEDS = {
  eqs: 'Announcement (EQS)',
  figures: 'Monthly figures',
  instruments: 'Instruments (CSV)',
  xetra: 'Xetra list (plan)',
};

/** true on the group brand host, where the sign-in session lives */
export const isImportHost = (hostname) => String(hostname || '').toLowerCase() === HOST;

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
      feed: RUN_FEEDS[item.feed] || item.feed || '',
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

/** GET /api/import/runs; { items } or { error } */
export async function loadRuns({ fetchFn = defaultFetch } = {}) {
  const r = await callJson('/api/import/runs', { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { items: r.body.items || [] } : { error: r.error };
}
