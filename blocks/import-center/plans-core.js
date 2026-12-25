/**
 * import-center plans core, no DOM: the import plans of the DA sheet /import-plans
 * (docs/api/README.md, "Import plans"): table rows, summary and state texts, Frankfurt times and
 * the run request. Same-origin with credentials like the imports.
 * Unit tests: test/import-center-plans.test.mjs.
 */
import { errorView, callJson } from './import-core.js';
import { resultLinks } from './results-core.js';
import { countText } from '../../scripts/counts.js';

export const PLANS_SHEET_URL = 'https://da.live/sheet#/moved-permanently/dbg-com/import-plans';
export const PLANS_REFRESH_MS = 30000;

const STATES = {
  due: 'Due', waiting: 'Waiting', running: 'Running', inactive: 'Inactive', invalid: 'Invalid', drop: 'File drop',
};
const when = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Berlin',
});
const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

/** "5,557 checked · 1 new · 0 changed · 1 removed"; '' without a summary */
export function planSummary(s) {
  if (!s || typeof s !== 'object') return '';
  const n = (v) => countText(v, 'en');
  return `${n(s.checked)} checked · ${n(s.added)} new · ${n(s.changed)} changed · ${n(s.removed)} removed`;
}

/** "file of 30 Nov 2026" for the date of the source file; '' when there is none */
export function fileDateLabel(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  return m ? `file of ${day.format(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))}` : '';
}

/** "Due", "Waiting", … */
export const stateLabel = (state) => STATES[state] || String(state || '');

/** "30 Nov, 20:52" in Frankfurt time; '' for no time */
export function frankfurtTime(iso) {
  const ms = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(ms) ? '' : when.format(ms);
}

function lastRunText(last) {
  if (!last) return 'never';
  let outcome = 'running';
  if (last.ok === true) outcome = 'ok';
  else if (last.ok === false) outcome = 'failed';
  return `${frankfurtTime(last.at)} · ${outcome}`;
}

function nextText(item) {
  if (item.error || !item.active || item.state === 'running' || item.state === 'drop') return '–';
  if (item.state === 'due' || !item.nextAt) return 'now';
  return frankfurtTime(item.nextAt);
}

/** rows of the plans table */
export function planRows(answer) {
  return (Array.isArray(answer?.items) ? answer.items : []).map((item) => {
    const last = item.lastRun || null;
    return {
      plan: String(item.plan || ''),
      // order 161: a connector plan by its number, connector and target
      feed: item.feed === 'connector' ? `#${item.number} · ${item.connector} → ${item.target}` : String(item.feed || ''),
      every: String(item.every || ''),
      active: item.active ? 'yes' : 'no',
      state: item.state || '',
      stateLabel: stateLabel(item.state),
      lastRun: lastRunText(last),
      lastOk: last ? last.ok ?? null : null,
      lastError: last?.error || '',
      summary: planSummary(last?.summary),
      fileDate: fileDateLabel(last?.summary?.fileDate),
      next: nextText(item),
      results: resultLinks({ target: item.target, feed: item.feed }),
      canRun: !item.error && Boolean(item.plan) && item.state !== 'drop',
      error: item.error || '',
    };
  });
}

/** { url, init } for POST /api/import/plans/run?plan= */
export function planRunRequest(plan) {
  return {
    url: `/api/import/plans/run?${new URLSearchParams({ plan })}`,
    init: { method: 'POST', credentials: 'include', headers: { accept: 'application/json' } },
  };
}

const defaultFetch = (...args) => window.fetch(...args);

/** a failed plan answer: sign-in and network as the imports, else the API's own words */
function planError(status, body) {
  if (status === 401 || status === 0) return errorView(status, body);
  const text = (typeof body?.message === 'string' && body.message)
    || (typeof body?.error === 'string' && body.error);
  return text ? { kind: 'other', message: text } : errorView(status, body);
}

/** run one plan now; { ok, result?, error? } (a 502 keeps its steps in result) */
export async function runPlan(plan, { fetchFn = defaultFetch } = {}) {
  const req = planRunRequest(plan);
  const r = await callJson(req.url, req.init, fetchFn);
  if (r.ok) return { ok: Boolean(r.body.ok), result: r.body };
  const result = r.body && Array.isArray(r.body.steps) ? r.body : undefined;
  return { ok: false, result, error: planError(r.status, r.body) };
}

/** GET /api/import/plans; { items, sheet } or { error } */
export async function loadPlans({ fetchFn = defaultFetch } = {}) {
  const r = await callJson('/api/import/plans', { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { items: r.body.items || [], sheet: r.body.sheet } : { error: r.error };
}
