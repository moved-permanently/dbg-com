import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDS, importRequest, runImport, runRows, indexedRequest, pollDecision, waitForIndex, duration,
  waitingLabel, searchableLabel, siteSearchUrl, productSearchUrl, faultyCsv, instrumentSummary,
  INDEX_POLL_MS, INDEX_MAX_MS,
} from '../blocks/import-center/import-core.js';
import { validIsin } from '../tools/workers/dbg-edge/src/import/instruments.js';

/* answers in the contract shape (docs/api/README.md, "Feed import") */
const PATH = '/dbg-de/feeds/eqs/20261130-183539-mainufer-solar-ag-erhoeht-prognose';
const SAMPLE = 'isin,wkn,name,type,issuer,underlying,currency,venue,maturity,strike\n'
  + 'QZ00TPBXE2A4,PBXE2A,"Turbo Long DAX 24.800 Demo-Feed",Knock-out,Mainufer Bank,DAX,EUR,Frankfurt,,24800\n'
  + 'QZ00TPBXE2B2,PBXE2B,"Discount Siemens 230 06/27 Demo-Feed",Discount-Zertifikat,Taunus Capital,Siemens,EUR,Frankfurt,2027-06-25,230\n'
  + 'QZ00TPBXE2C0,PBXE2C,"Faktor Long SAP 5x Demo-Feed",Faktor-Zertifikat,Westhafen Invest,SAP,EUR,Frankfurt,,\n';
const INSTRUMENTS = {
  ok: true,
  feed: 'instruments',
  count: 3,
  inserted: 3,
  updated: 0,
  isins: ['QZ00TPBXE2A4', 'QZ00TPBXE2B2', 'QZ00TPBXE2C0'],
  url: 'https://deutsche-boerse.goeslive.today/dbg-de/produktsuche?q=QZ00TPBXE2A4',
  title: '3 Instrumente (Demo-Feed)',
  steps: [{ step: 'parse', ms: 1 }, { step: 'store', ms: 212 }, { step: 'verify', ms: 187 }],
  totalMs: 400,
};

function stub(answers) {
  const calls = [];
  const queue = [...answers];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    const [status, body] = queue.length > 1 ? queue.shift() : queue[0];
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}

/** a clock that moves only when the poller sleeps */
function clock() {
  let t = 0;
  const sleeps = [];
  return {
    now: () => t,
    sleep: async (ms) => { sleeps.push(ms); t += ms; },
    sleeps,
  };
}

test('the indexed check is a relative GET with credentials and the encoded path', () => {
  const r = indexedRequest(PATH);
  assert.equal(r.url, `/api/import/indexed?path=${encodeURIComponent(PATH)}`);
  assert.equal(r.init.credentials, 'include');
  assert.equal(r.init.method, undefined, 'GET');
});

test('poll decision: done when indexed, stop on 401/404/400, wait every 3 s, give up after 2.5 min', () => {
  assert.equal(INDEX_POLL_MS, 3000);
  assert.equal(INDEX_MAX_MS, 150000);
  assert.deepEqual(pollDecision({ elapsedMs: 36000, status: 200, body: { indexed: true, indexedAfterMs: 34900 } }), { action: 'done', afterMs: 34900 });
  assert.deepEqual(pollDecision({ elapsedMs: 36000, status: 200, body: { indexed: true } }), { action: 'done', afterMs: 36000 });
  assert.deepEqual(pollDecision({ elapsedMs: 9000, status: 200, body: { indexed: false, indexedAfterMs: null } }), { action: 'wait', waitMs: 3000 });
  assert.deepEqual(pollDecision({ elapsedMs: 9000, status: 0 }), { action: 'wait', waitMs: 3000 }, 'a network hiccup does not end the wait');
  assert.deepEqual(pollDecision({ elapsedMs: 9000, status: 503, body: {} }), { action: 'wait', waitMs: 3000 });
  assert.equal(pollDecision({ elapsedMs: 3000, status: 401, body: {} }).action, 'stop');
  assert.equal(pollDecision({ elapsedMs: 3000, status: 401, body: {} }).error.kind, 'signin');
  const gone = pollDecision({ elapsedMs: 3000, status: 404, body: { error: 'not-found', message: 'no published import at /x' } });
  assert.deepEqual(gone, { action: 'stop', error: { kind: 'other', message: 'no published import at /x' } });
  assert.equal(pollDecision({ elapsedMs: 147000, status: 200, body: { indexed: false } }).action, 'timeout');
  assert.equal(pollDecision({ elapsedMs: 146999, status: 200, body: { indexed: false } }).action, 'wait');
});

test('waitForIndex polls every 3 s until indexed, ticking the waited time', async () => {
  const c = clock();
  const s = stub([[200, { indexed: false }], [200, { indexed: false }], [200, { path: PATH, indexed: true, indexedAfterMs: 8800 }]]);
  const ticks = [];
  const r = await waitForIndex(PATH, {
    fetchFn: s.fn, now: c.now, sleep: c.sleep, onPoll: (ms) => ticks.push(ms),
  });
  assert.deepEqual(r, { state: 'indexed', afterMs: 8800 });
  assert.equal(s.calls.length, 3);
  assert.deepEqual(c.sleeps, [3000, 3000, 3000], 'the first check waits 3 s too');
  assert.deepEqual(ticks, [3000, 6000, 9000]);
  assert.equal(s.calls[0].url, indexedRequest(PATH).url);
});

test('waitForIndex gives up after about 2.5 minutes, stops on 401, and on abort', async () => {
  const c = clock();
  const never = stub([[200, { indexed: false }]]);
  const r = await waitForIndex(PATH, { fetchFn: never.fn, now: c.now, sleep: c.sleep });
  assert.equal(r.state, 'timeout');
  assert.equal(r.waitedMs, 147000);
  assert.equal(never.calls.length, 49);

  const c2 = clock();
  const signin = await waitForIndex(PATH, { fetchFn: stub([[401, {}]]).fn, now: c2.now, sleep: c2.sleep });
  assert.equal(signin.state, 'error');
  assert.equal(signin.error.kind, 'signin');

  const controller = new AbortController();
  const c3 = clock();
  const s3 = stub([[200, { indexed: false }]]);
  const aborted = await waitForIndex(PATH, {
    fetchFn: s3.fn,
    now: c3.now,
    sleep: async (ms) => { await c3.sleep(ms); if (c3.now() >= 6000) controller.abort(); },
    signal: controller.signal,
  });
  assert.equal(aborted.state, 'aborted');
  assert.equal(s3.calls.length, 1, 'no request after the abort');
  assert.equal(s3.calls[0].init.signal, controller.signal, 'a request in flight is cancelled too');
});

test('durations and the waiting and searchable labels', () => {
  assert.equal(duration(400), '0.4 s');
  assert.equal(duration(12400), '12 s');
  assert.equal(duration(34900), '35 s');
  assert.equal(duration(72000), '1 min 12 s');
  assert.equal(duration(150000), '2 min 30 s');
  assert.equal(duration(undefined), '–');
  assert.equal(waitingLabel(12400), 'Waiting for the search index … 12 s');
  assert.equal(searchableLabel(34900), 'Searchable after 35 s');
});

test('links to the site search for a title and to the product search for an ISIN', () => {
  assert.equal(siteSearchUrl('Mainufer Solar AG erhöht Prognose'), 'https://deutsche-boerse.goeslive.today/dbg-de/suche?q=Mainufer+Solar+AG+erh%C3%B6ht+Prognose');
  assert.equal(siteSearchUrl('A & B'), 'https://deutsche-boerse.goeslive.today/dbg-de/suche?q=A+%26+B');
  assert.equal(productSearchUrl('QZ00TPBXE2A4'), 'https://deutsche-boerse.goeslive.today/dbg-de/produktsuche?q=QZ00TPBXE2A4');
});

test('instruments: a feed of its own with a CSV request', () => {
  assert.equal(FEEDS.instruments.label, 'Instruments (CSV)');
  const r = importRequest('instruments', SAMPLE);
  assert.equal(r.url, '/api/import/instruments');
  assert.equal(r.init.headers['content-type'], 'text/csv');
  assert.equal(r.init.credentials, 'include');
});

test('faultyCsv: the last row gets one wrong ISIN check digit, everything else stays', () => {
  const bad = faultyCsv(SAMPLE);
  const lines = bad.trim().split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines.slice(0, 3).join('\n'), SAMPLE.trim().split('\n').slice(0, 3).join('\n'));
  const isin = lines[3].split(',')[0];
  assert.equal(isin, 'QZ00TPBXE2C1');
  assert.equal(validIsin('QZ00TPBXE2C0'), true);
  assert.equal(validIsin(isin), false, 'the Worker refuses it');
  assert.equal(lines[3].slice(12), SAMPLE.trim().split('\n')[3].slice(12));
  assert.equal(faultyCsv('name,isin\n"A, B",DE0005810055').split('\n')[1], '"A, B",DE0005810056', 'quoted commas and the isin column are respected');
  assert.equal(faultyCsv('isin\nDE0005810059'), 'isin\nDE0005810050', '9 wraps to 0');
  assert.equal(faultyCsv('name\nx'), 'name\nx', 'no isin column: unchanged');
  assert.equal(faultyCsv(''), '');
});

test('instrument summary and import against a stubbed answer', async () => {
  assert.equal(instrumentSummary(INSTRUMENTS), '3 instruments searchable after 0.4 s');
  assert.equal(instrumentSummary({ ...INSTRUMENTS, count: 1, totalMs: 1234 }), '1 instrument searchable after 1.2 s');
  const s = stub([[200, INSTRUMENTS]]);
  const r = await runImport('instruments', SAMPLE, { fetchFn: s.fn });
  assert.equal(r.ok, true);
  assert.deepEqual(r.result.isins, INSTRUMENTS.isins);
  const refused = await runImport('instruments', faultyCsv(SAMPLE), {
    fetchFn: stub([[400, { error: 'bad-feed', message: 'row 4: QZ00TPBXE2C1 is no valid ISIN (format or check digit)' }]]).fn,
  });
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.error, { kind: 'input', message: 'row 4: QZ00TPBXE2C1 is no valid ISIN (format or check digit)' });
});

test('recent imports: searchable after from indexedMs, instrument runs link to the product search', () => {
  const rows = runRows([
    { feed: 'eqs', path: PATH, url: `https://deutsche-boerse.goeslive.today${PATH}`, title: 'T', ok: true, totalMs: 5893, indexedMs: 34900 },
    { feed: 'figures', path: '/dbg-de/feeds/figures/2026-11', ok: true, totalMs: 4000, indexedMs: null },
    { feed: 'instruments', path: '/dbg-de/produktsuche?q=QZ00TPBXE2A4', url: INSTRUMENTS.url, title: INSTRUMENTS.title, ok: true, totalMs: 400, indexedMs: null },
  ]);
  assert.deepEqual(rows.map((r) => r.searchable), ['35 s', '', '']);
  assert.equal(rows[2].feed, 'Instruments (CSV)');
  assert.equal(rows[2].href, INSTRUMENTS.url);
});
