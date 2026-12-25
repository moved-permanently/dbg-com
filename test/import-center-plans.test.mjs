import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANS_SHEET_URL, PLANS_REFRESH_MS, planSummary, fileDateLabel, stateLabel, frankfurtTime,
  planRows, planRunRequest, runPlan, loadPlans,
} from '../blocks/import-center/plans-core.js';
import { runRows, timeline } from '../blocks/import-center/import-core.js';

/* answers in the contract shape (docs/api/README.md, "Import plans"), values as measured tonight */
const SUMMARY = {
  fileDate: '2026-11-30', checked: 5557, added: 1, changed: 0, removed: 1,
};
const PLANS = {
  sheet: '/import-plans',
  items: [
    {
      plan: 'xetra-daily',
      feed: 'xetra-instruments',
      every: '6h',
      active: true,
      error: null,
      state: 'waiting',
      nextAt: '2026-12-01T01:52:00.000Z',
      lastRun: {
        at: '2026-11-30T19:52:00.000Z', ok: true, ms: 702, summary: SUMMARY, error: null,
      },
    },
    {
      plan: 'xetra-test', feed: 'xetra-instruments', every: '1d', active: false, error: null, state: 'inactive', nextAt: null, lastRun: null,
    },
    {
      plan: 'news', feed: 'rss', every: '5m', active: true, error: 'unknown feed "rss" (known: xetra-instruments)', state: 'invalid', nextAt: null, lastRun: null,
    },
    {
      plan: 'xetra-hourly',
      feed: 'xetra-instruments',
      every: '1h',
      active: true,
      error: null,
      state: 'due',
      nextAt: '2026-11-30T19:45:00.000Z',
      lastRun: {
        at: '2026-11-30T19:30:00.000Z', ok: false, ms: 1203, summary: null, error: 'https://www.cashmarket.deutsche-boerse.com/… answered 503',
      },
    },
    {
      plan: 'xetra-now',
      feed: 'xetra-instruments',
      every: '30m',
      active: true,
      error: null,
      state: 'running',
      nextAt: null,
      lastRun: {
        at: '2026-11-30T20:00:10.000Z', ok: null, ms: null, summary: null, error: null,
      },
    },
  ],
};
const STEPS = [
  { step: 'source', ms: 310 }, { step: 'parse', ms: 120 },
  { step: 'compare', ms: 90, added: 1, changed: 0, removed: 1 }, { step: 'store', ms: 60 },
  { step: 'verify', ms: 122, found: true, removedGone: true },
];
const RUN = {
  ok: true,
  plan: 'xetra-daily',
  feed: 'xetra-instruments',
  summary: SUMMARY,
  title: 'Xetra-Instrumentliste vom 30.11.2026: 5.557 geprüft, 1 neu, 0 geändert, 1 entfernt',
  path: '/dbg-de/produktsuche?q=DE000A40ZW88',
  url: 'https://deutsche-boerse.goeslive.today/dbg-de/produktsuche?q=DE000A40ZW88',
  steps: STEPS,
  totalMs: 702,
  at: '2026-11-30T19:52:00.000Z',
  by: 'someone@adobe.com',
  error: null,
};
const REFUSED = {
  ...RUN,
  ok: false,
  summary: { ...SUMMARY, changed: 700, removed: 20 },
  path: null,
  url: null,
  title: 'xetra-daily: fehlgeschlagen',
  steps: STEPS.slice(0, 3),
  error: 'the file would remove or change 720 of 5557 Xetra instruments (at most 556 per run); nothing was written',
};

function stub(status, body) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}

test('the sheet in Document Authoring and the refresh interval', () => {
  assert.equal(PLANS_SHEET_URL, 'https://da.live/sheet#/moved-permanently/dbg-com/import-plans');
  assert.equal(PLANS_REFRESH_MS, 30000);
});

test('summary text and file date', () => {
  assert.equal(planSummary(SUMMARY), '5,557 checked · 1 new · 0 changed · 1 removed');
  assert.equal(planSummary({ checked: 0, added: 0, changed: 0, removed: 0 }), '0 checked · 0 new · 0 changed · 0 removed');
  assert.equal(planSummary(null), '');
  assert.equal(fileDateLabel('2026-11-30'), 'file of 30 Nov 2026');
  assert.equal(fileDateLabel(''), '');
  assert.equal(fileDateLabel('soon'), '');
});

test('state labels', () => {
  assert.deepEqual(['due', 'waiting', 'running', 'inactive', 'invalid'].map(stateLabel), ['Due', 'Waiting', 'Running', 'Inactive', 'Invalid']);
  assert.equal(stateLabel('later'), 'later');
  assert.equal(stateLabel(undefined), '');
});

test('Frankfurt times for the table', () => {
  assert.equal(frankfurtTime('2026-11-30T19:52:00.000Z'), '30 Nov, 20:52');
  assert.equal(frankfurtTime('2026-07-01T10:00:00Z'), '1 Jul, 12:00');
  assert.equal(frankfurtTime(null), '');
  assert.equal(frankfurtTime('nonsense'), '');
});

test('plan rows: state, last run with ok or error, summary, file date, next run, runnable', () => {
  const rows = planRows(PLANS);
  assert.deepEqual(rows[0], {
    plan: 'xetra-daily',
    feed: 'xetra-instruments',
    every: '6h',
    active: 'yes',
    state: 'waiting',
    stateLabel: 'Waiting',
    lastRun: '30 Nov, 20:52 · ok',
    lastOk: true,
    lastError: '',
    summary: '5,557 checked · 1 new · 0 changed · 1 removed',
    fileDate: 'file of 30 Nov 2026',
    next: '1 Dec, 02:52',
    results: [{ text: 'Product search', href: 'https://deutsche-boerse.goeslive.today/dbg-en/product-search' }],
    canRun: true,
    error: '',
  });
  assert.equal(rows[1].active, 'no');
  assert.equal(rows[1].lastRun, 'never');
  assert.equal(rows[1].next, '–', 'inactive plans do not run on their own');
  assert.equal(rows[1].canRun, true, 'an inactive plan can be run by hand');
  assert.equal(rows[2].canRun, false, 'an invalid plan cannot run');
  assert.equal(rows[2].error, 'unknown feed "rss" (known: xetra-instruments)');
  assert.equal(rows[2].next, '–');
  assert.equal(rows[3].lastRun, '30 Nov, 20:30 · failed');
  assert.equal(rows[3].lastOk, false);
  assert.equal(rows[3].lastError, 'https://www.cashmarket.deutsche-boerse.com/… answered 503');
  assert.equal(rows[3].summary, '');
  assert.equal(rows[3].next, 'now');
  assert.equal(rows[4].lastRun, '30 Nov, 21:00 · running');
  assert.equal(rows[4].lastOk, null);
  assert.equal(rows[4].next, '–', 'running: no next time yet');
  assert.deepEqual(planRows({}), []);
  assert.deepEqual(planRows(undefined), []);
});

test('a due plan that never ran runs now', () => {
  const [row] = planRows({ items: [{ ...PLANS.items[1], active: true, state: 'due' }] });
  assert.equal(row.next, 'now');
  assert.equal(row.lastRun, 'never');
});

test('the run request is a same-origin POST with credentials and the encoded plan', () => {
  const r = planRunRequest('xetra daily');
  assert.equal(r.url, '/api/import/plans/run?plan=xetra+daily');
  assert.equal(r.init.method, 'POST');
  assert.equal(r.init.credentials, 'include');
});

test('runPlan against stubbed answers: success, 502 with error and steps, 404, 401, offline', async () => {
  const ok = stub(200, RUN);
  const r = await runPlan('xetra-daily', { fetchFn: ok.fn });
  assert.equal(r.ok, true);
  assert.equal(r.result.url, RUN.url);
  assert.equal(ok.calls[0].url, '/api/import/plans/run?plan=xetra-daily');

  const refused = await runPlan('xetra-daily', { fetchFn: stub(502, REFUSED).fn });
  assert.equal(refused.ok, false);
  assert.equal(refused.error.message, REFUSED.error);
  assert.equal(refused.result.steps.length, 3, 'the steps of a failed run stay for the timeline');

  const missing = await runPlan('gone', { fetchFn: stub(404, { error: 'not-found', message: 'no plan "gone" in the sheet' }).fn });
  assert.equal(missing.error.message, 'no plan "gone" in the sheet');
  assert.equal((await runPlan('x', { fetchFn: stub(401, {}).fn })).error.kind, 'signin');
  assert.equal((await runPlan('x', { fetchFn: stub('offline').fn })).error.kind, 'network');
});

test('loadPlans reads the list with credentials', async () => {
  const s = stub(200, PLANS);
  const r = await loadPlans({ fetchFn: s.fn });
  assert.equal(r.items.length, 5);
  assert.equal(s.calls[0].url, '/api/import/plans');
  assert.equal(s.calls[0].init.credentials, 'include');
  assert.equal((await loadPlans({ fetchFn: stub(401, {}).fn })).error.kind, 'signin');
});

test('plan runs in the recent imports: a readable feed, a link to their url, none without one', () => {
  const rows = runRows([
    { ...RUN, feed: 'xetra', indexedMs: null },
    { ...REFUSED, feed: 'xetra', indexedMs: null },
  ]);
  assert.equal(rows[0].feed, 'Xetra list (plan)');
  assert.equal(rows[0].href, RUN.url);
  assert.equal(rows[1].href, '', 'a refused run has no page to link to');
});

test('the plan steps have labels', () => {
  assert.deepEqual(timeline(STEPS).map((s) => s.label), ['Source', 'Parse', 'Compare', 'Store', 'Verify']);
});
