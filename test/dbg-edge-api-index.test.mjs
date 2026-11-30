import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { session, walk } from '../tools/workers/dbg-edge/src/api/index-sim.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const env = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};
const DAX = 'DE0008469008';

function withFetch() {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('/overallstatistics/34642')) return new Response(fixture('eurex-fdax-overallstatistics.json'));
    return new Response('unexpected', { status: 500 });
  };
}

test('session: trading day 09:00-17:30 Frankfurt time; weekends and early mornings use the last full day', () => {
  const during = session(new Date('2026-11-30T12:00:00Z')); // Monday 13:00 CET
  assert.equal(during.date, '2026-11-30');
  assert.equal(during.open, '2026-11-30T08:00:00.000Z');
  assert.equal(during.minutes, 240);
  const evening = session(new Date('2026-11-30T19:00:00Z'));
  assert.equal(evening.minutes, 510);
  const saturday = session(new Date('2026-12-05T10:00:00Z'));
  assert.equal(saturday.date, '2026-12-04');
  assert.equal(saturday.minutes, 510);
  const early = session(new Date('2026-12-01T06:00:00Z')); // Tuesday 07:00 CET
  assert.equal(early.date, '2026-11-30');
});

test('session: Xetra holidays use the last trading day', () => {
  assert.equal(session(new Date('2026-12-24T12:00:00Z')).date, '2026-12-23');
  assert.equal(session(new Date('2026-12-28T07:00:00Z')).date, '2026-12-23', 'early Monday after Christmas');
  assert.equal(session(new Date('2027-01-01T12:00:00Z')).date, '2026-12-30');
  assert.equal(session(new Date('2027-03-29T12:00:00Z')).date, '2027-03-25', 'Easter Monday after Good Friday');
});

test('walk is deterministic per day and stays within a plausible day range', () => {
  const a = walk('2026-11-30', DAX, 510);
  const b = walk('2026-11-30', DAX, 510);
  const c = walk('2026-12-01', DAX, 510);
  assert.equal(a.length, 511);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a[0], 0);
  assert.ok(a.every((r) => Math.abs(r) < 0.04), 'within +-4 %');
});

test('GET /api/market/index/{isin}: snapshot from the simulated feed on the real previous close, marked mock', async () => {
  withFetch();
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/market/index/${DAX}`), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.isin, DAX);
  assert.equal(body.name, 'DAX');
  assert.equal(body.prevClose, 25441.24);
  assert.ok(body.dayLow <= body.last && body.last <= body.dayHigh);
  assert.equal(Math.round((body.last - body.prevClose) * 100) / 100, body.change);
  assert.equal(body.meta.mock, true);
  assert.match(body.meta.source, /simulated/i);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('GET /api/market/index/{isin}/intraday: points per resolution from the open, first point is the open', async () => {
  withFetch();
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/market/index/${DAX}/intraday?resolution=15`), env);
  const body = await res.json();
  assert.equal(body.resolution, 15);
  assert.ok(body.points.length >= 1 && body.points.length <= 35);
  assert.match(body.points[0].t, /T08:00:00\.000Z$|T07:00:00\.000Z$/);
  const bad = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/market/index/${DAX}/intraday?resolution=7`), env);
  assert.equal(bad.status, 400);
});

test('GET /api/market/index/{isin}/constituents: 40 rows, sorted as asked', async () => {
  withFetch();
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/market/index/${DAX}/constituents?sort=change&order=desc`), env);
  const body = await res.json();
  assert.equal(body.items.length, 40);
  const sap = body.items.find((i) => i.isin === 'DE0007164600');
  assert.equal(sap.wkn, '716460');
  assert.equal(sap.name, 'SAP SE');
  const changes = body.items.map((i) => i.changePercent);
  assert.deepEqual(changes, [...changes].sort((x, y) => y - x));
  assert.equal(body.meta.mock, true);
});

test('only the DAX is simulated; other indexes answer 404', async () => {
  withFetch();
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/market/index/DE0008467416'), env);
  assert.equal(res.status, 404);
});

test('day high and low are the extremes of the 5-minute intraday series the chart draws', async () => {
  withFetch();
  const get = async (path) => (await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/market/index/${DAX}${path}`), env)).json();
  const snap = await get('');
  const values = (await get('/intraday?resolution=5')).points.map((p) => p.v);
  assert.equal(snap.dayHigh, Math.max(...values));
  assert.equal(snap.dayLow, Math.min(...values));
});
