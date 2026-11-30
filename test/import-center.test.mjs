import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isImportHost, importRequest, timeline, seconds, errorView, runRows, defaultMonth,
  runImport, loadRuns, loadSample, SIGN_IN,
} from '../blocks/import-center/import-core.js';

/* answers in the contract shape (docs/api/README.md, "Feed import") */
const STEPS = [
  { step: 'parse', ms: 0 }, { step: 'render', ms: 0 }, { step: 'store', ms: 90 },
  { step: 'preview', ms: 1587, status: 200 }, { step: 'publish', ms: 3353, status: 200 },
  { step: 'verify', ms: 863, status: 200 },
];
const OK = {
  ok: true,
  feed: 'eqs',
  path: '/dbg-de/feeds/eqs/20261130-183539-mainufer-solar-ag-erhoeht-prognose',
  url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/20261130-183539-mainufer-solar-ag-erhoeht-prognose',
  title: 'Mainufer Solar AG erhöht Prognose',
  by: 'someone@adobe.com',
  at: '2026-11-30T18:35:39.000Z',
  totalMs: 5893,
  steps: STEPS,
};
const FAILED = {
  ...OK,
  ok: false,
  totalMs: 1712,
  steps: [...STEPS.slice(0, 3), { step: 'preview', ms: 1622, status: 403 }],
};

/** a stub fetch: records calls, answers with the given status and JSON (or throws) */
function stub(status, body) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status, headers: { 'content-type': 'application/json' },
    });
  };
  return { fn, calls };
}

test('imports run only on the group brand host (the sign-in cookie lives there)', () => {
  assert.equal(isImportHost('deutsche-boerse.goeslive.today'), true);
  assert.equal(isImportHost('DEUTSCHE-BOERSE.goeslive.today'), true);
  assert.equal(isImportHost('main--dbg-com--moved-permanently.aem.page'), false);
  assert.equal(isImportHost('eurex.goeslive.today'), false);
  assert.equal(isImportHost('localhost'), false);
  assert.equal(isImportHost('deutsche-boerse.goeslive.today.evil.example'), false);
});

test('importRequest: relative same-origin POST with credentials; figures carry the month', () => {
  const eqs = importRequest('eqs', '{"headline":"x"}');
  assert.equal(eqs.url, '/api/import/eqs');
  assert.equal(eqs.init.method, 'POST');
  assert.equal(eqs.init.credentials, 'include');
  assert.equal(eqs.init.headers['content-type'], 'application/json');
  assert.equal(eqs.init.body, '{"headline":"x"}');
  const fig = importRequest('figures', 'section,label,current,previous', '2026-11');
  assert.equal(fig.url, '/api/import/figures?month=2026-11');
  assert.equal(fig.init.headers['content-type'], 'text/csv');
  assert.throws(() => importRequest('figures', 'x', '11/2026'), /month/i);
  assert.throws(() => importRequest('news', 'x'), /feed/i);
});

test('defaultMonth is this month in Frankfurt', () => {
  assert.equal(defaultMonth(new Date('2026-11-30T22:59:00Z')), '2026-11');
  assert.equal(defaultMonth(new Date('2026-11-30T23:01:00Z')), '2026-12');
});

test('seconds: total in seconds with one decimal', () => {
  assert.equal(seconds(5893), '5.9 s');
  assert.equal(seconds(0), '0.0 s');
  assert.equal(seconds(12345), '12.3 s');
  assert.equal(seconds(undefined), '–');
});

test('timeline: one entry per step with label, ms, share of the total, failed flag', () => {
  const t = timeline(STEPS);
  assert.deepEqual(t.map((s) => s.label), ['Parse', 'Render', 'Store', 'Preview', 'Publish', 'Verify']);
  assert.deepEqual(t.map((s) => s.ms), [0, 0, 90, 1587, 3353, 863]);
  assert.equal(Math.round(t.reduce((a, s) => a + s.pct, 0)), 100);
  assert.equal(t[4].pct.toFixed(1), ((3353 / 5893) * 100).toFixed(1));
  assert.ok(t.every((s) => !s.failed));
  const f = timeline(FAILED.steps);
  assert.equal(f.at(-1).failed, true);
  assert.equal(f.at(-1).status, 403);
  assert.deepEqual(timeline([]), []);
  assert.deepEqual(timeline(undefined), []);
  assert.equal(timeline([{ step: 'later', ms: 5 }])[0].label, 'later');
});

test('errorView: 401 sign-in link, 400 message at the item, 502 failing step, 503 not set up', () => {
  assert.deepEqual(errorView(401, { error: 'unauthorized' }), {
    kind: 'signin', message: 'Sign in to import.', href: SIGN_IN,
  });
  assert.equal(SIGN_IN, '/_dbg-auth/login?return=/migration-status/import-center');
  assert.deepEqual(errorView(400, { error: 'bad-feed', message: 'the EQS item is not JSON' }), {
    kind: 'input', message: 'the EQS item is not JSON',
  });
  assert.deepEqual(errorView(502, FAILED), {
    kind: 'step', step: 'preview', status: 403, message: 'Preview failed with status 403.',
  });
  assert.equal(errorView(502, { error: 'upstream', message: 'upstream answered 500' }).message, 'upstream answered 500');
  assert.deepEqual(errorView(503, { error: 'unavailable' }), { kind: 'unavailable', message: 'The import is not set up.' });
  assert.equal(errorView(0).kind, 'network');
  assert.equal(errorView(500, { message: 'internal error' }).message, 'Import failed (500): internal error');
});

test('runRows: time, feed, linked title, total, ok, by; tolerant of missing fields', () => {
  const rows = runRows([OK, FAILED, { feed: 'figures', path: '/dbg-de/feeds/figures/2026-11' }], { locale: 'en-GB', timeZone: 'Europe/Berlin' });
  assert.deepEqual(rows[0], {
    time: '30 Nov, 19:35:39',
    feed: 'Announcement (EQS)',
    title: 'Mainufer Solar AG erhöht Prognose',
    href: OK.url,
    total: '5.9 s',
    searchable: '',
    ok: true,
    by: 'someone@adobe.com',
  });
  assert.equal(rows[1].ok, false);
  assert.equal(rows[2].feed, 'Monthly figures');
  assert.equal(rows[2].title, '/dbg-de/feeds/figures/2026-11');
  assert.equal(rows[2].href, 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/figures/2026-11');
  assert.equal(rows[2].time, '');
  assert.equal(rows[2].total, '–');
  assert.equal(rows[2].by, '');
  assert.equal(runRows([{ url: ['javascript', 'x'].join(':'), path: '/a', title: 't' }])[0].href, 'https://deutsche-boerse.goeslive.today/a');
});

test('runImport against stubbed answers: success, 502 with steps, 401, 400, 503, offline', async () => {
  const ok = stub(200, OK);
  const r = await runImport('eqs', '{}', { fetchFn: ok.fn });
  assert.equal(r.ok, true);
  assert.equal(r.result.title, OK.title);
  assert.equal(ok.calls[0].url, '/api/import/eqs');
  assert.equal(ok.calls[0].init.credentials, 'include');

  const bad = await runImport('figures', 'csv', { month: '2026-11', fetchFn: stub(502, FAILED).fn });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.kind, 'step');
  assert.equal(bad.result.steps.length, 4, 'the steps of a failed run are kept for the timeline');

  assert.equal((await runImport('eqs', '', { fetchFn: stub(401, { error: 'unauthorized' }).fn })).error.kind, 'signin');
  assert.equal((await runImport('eqs', '{', { fetchFn: stub(400, { error: 'bad-feed', message: 'the EQS item is not JSON' }).fn })).error.message, 'the EQS item is not JSON');
  assert.equal((await runImport('eqs', '', { fetchFn: stub(503, { error: 'unavailable' }).fn })).error.kind, 'unavailable');
  assert.equal((await runImport('eqs', '', { fetchFn: stub('offline').fn })).error.kind, 'network');
  assert.equal((await runImport('eqs', '', { fetchFn: stub(504, '<html>timeout</html>').fn })).error.kind, 'other');
  const month = await runImport('figures', 'csv', { month: 'Nov', fetchFn: stub(200, OK).fn });
  assert.equal(month.error.kind, 'input');
});

test('loadRuns and loadSample read the lists with credentials; errors map like imports', async () => {
  const runs = stub(200, { items: [OK, FAILED] });
  const r = await loadRuns({ fetchFn: runs.fn });
  assert.equal(r.items.length, 2);
  assert.equal(runs.calls[0].url, '/api/import/runs');
  assert.equal(runs.calls[0].init.credentials, 'include');
  assert.equal((await loadRuns({ fetchFn: stub(401, {}).fn })).error.kind, 'signin');
  const sample = await loadSample('figures', { fetchFn: stub(200, { feed: 'figures', contentType: 'text/csv', body: 'a,b' }).fn });
  assert.equal(sample.body, 'a,b');
  assert.equal((await loadSample('eqs', { fetchFn: stub('offline').fn })).error.kind, 'network');
});
