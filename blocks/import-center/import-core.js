/**
 * import-center core, no DOM: requests to the feed import (docs/api/README.md, "Feed import"),
 * the step timeline, error mapping and the rows of the recent-imports table.
 * The import needs the sign-in cookie of the status pages, which exists only on the group brand
 * host, so every call is relative and same-origin with credentials (not fetchApi()).
 * Unit tests: test/import-center.test.mjs.
 */

export const HOST = 'deutsche-boerse.goeslive.today';
export const PAGE = '/migration-status/import-center';
export const SIGN_IN = `/_dbg-auth/login?return=${PAGE}`;
export const FEEDS = {
  eqs: { label: 'Announcement (EQS)', type: 'application/json' },
  figures: { label: 'Monthly figures', type: 'text/csv' },
};
const STEP_LABELS = {
  parse: 'Parse', render: 'Render', store: 'Store', preview: 'Preview', publish: 'Publish', verify: 'Verify',
};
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

const pageUrl = (item) => (/^https:\/\//i.test(item.url || '') ? item.url : `https://${HOST}${item.path || '/'}`);

/** rows of the recent-imports table */
export function runRows(items = [], { locale = 'en-GB', timeZone } = {}) {
  const fmt = new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone,
  });
  return (items || []).map((item) => {
    const at = item.at ? new Date(item.at) : null;
    return {
      time: at && !Number.isNaN(at.getTime()) ? fmt.format(at) : '',
      feed: FEEDS[item.feed]?.label || item.feed || '',
      title: item.title || item.path || '',
      href: pageUrl(item),
      total: seconds(item.totalMs),
      ok: Boolean(item.ok),
      by: item.by || '',
    };
  });
}

async function call(url, init, fetchFn) {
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
  const r = await call(req.url, req.init, fetchFn);
  const result = r.body && Array.isArray(r.body.steps) ? r.body : undefined;
  if (r.ok) return { ok: Boolean(r.body.ok), result: r.body };
  return { ok: false, result, error: r.error };
}

/** GET /api/import/runs; { items } or { error } */
export async function loadRuns({ fetchFn = defaultFetch } = {}) {
  const r = await call('/api/import/runs', { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { items: r.body.items || [] } : { error: r.error };
}

/** GET /api/import/sample/{feed}; { body, contentType } or { error } */
export async function loadSample(feed, { fetchFn = defaultFetch } = {}) {
  const r = await call(`/api/import/sample/${feed}`, { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { body: r.body.body || '', contentType: r.body.contentType } : { error: r.error };
}
