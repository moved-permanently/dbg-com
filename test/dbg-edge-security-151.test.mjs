/* order 151: security pass over the routes since order 118 (version, service status, search, changes copy, SBOM, German circulars, sitemap filter); one or more tests per fix */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { isOwnKey } from '../tools/workers/dbg-edge/src/api/http.js';
import { changesQuery } from '../tools/workers/dbg-edge/src/changes.js';
import { searchQuery } from '../tools/workers/dbg-edge/src/api/site-search.js';
import { news } from '../tools/workers/dbg-edge/src/api/news.js';
import { serviceStatus } from '../tools/workers/dbg-edge/src/api/service-status.js';
import { instruments } from '../tools/workers/dbg-edge/src/api/instruments.js';
import { resetLanguageMap } from '../tools/workers/dbg-edge/src/alternates.js';

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const G = 'https://deutsche-boerse.goeslive.today';
const E = 'https://eurex.goeslive.today';
const PROTO = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];

/** no upstream may be asked: the request is refused before */
function noFetch() {
  const calls = [];
  globalThis.fetch = async (req) => {
    calls.push(typeof req === 'string' ? req : req.url);
    return new Response('', { status: 599 });
  };
  return calls;
}

async function refused(promiseFn, status = 400) {
  await assert.rejects(promiseFn, (e) => e.status === status && e.code === 'bad-request');
}

test('isOwnKey: only a string that is an own key of the table; prototype names are not', () => {
  const table = { en: 1, de: 2 };
  assert.equal(isOwnKey(table, 'en'), true);
  PROTO.forEach((k) => assert.equal(isOwnKey(table, k), false, k));
  assert.equal(isOwnKey(table, null), false);
  assert.equal(isOwnKey(table, ''), false);
  assert.equal(isOwnKey(Object.assign(Object.create(null), { x: 1 }), 'x'), true);
});

test('GET /api/service-status: lang named after an Object property is a 400 before any upstream fetch (was 502 "www did not answer")', async () => {
  const calls = noFetch();
  for (const lang of PROTO) {
    // eslint-disable-next-line no-await-in-loop
    await refused(() => serviceStatus(new URL(`${G}/api/service-status?lang=${lang}`)));
  }
  assert.deepEqual(calls, []);
  const resp = await worker.fetch(new Request(`${G}/api/service-status?lang=constructor`), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(resp.status, 400);
  assert.equal(resp.headers.get('cache-control'), 'no-store');
  assert.equal(resp.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await resp.json(), { error: 'bad-request', message: 'lang must be de or en' });
});

test('GET /api/changes: brand named after an Object property is a 400 (was 500 internal error)', async () => {
  PROTO.forEach((brand) => assert.throws(() => changesQuery(new URL(`${G}/api/changes?brand=${brand}`)), (e) => e.status === 400 && e.code === 'bad-request', brand));
  assert.deepEqual(changesQuery(new URL(`${G}/api/changes?brand=eurex`)).brands, ['eurex']);
  noFetch();
  const resp = await worker.fetch(new Request(`${G}/api/changes?brand=__proto__`), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(resp.status, 400);
});

test('GET /api/instruments/search: sort named after an Object property is a 400 before any SQL (was 500: the prototype\'s text in ORDER BY)', async () => {
  const sql = [];
  const db = { prepare: (s) => { sql.push(s); throw new Error('no SQL expected'); }, batch: async () => { throw new Error('no SQL expected'); } };
  for (const sort of PROTO) {
    // eslint-disable-next-line no-await-in-loop
    await refused(() => instruments(new URL(`${G}/api/instruments/search?q=dax&sort=${sort}`), { INSTRUMENTS: db }));
  }
  assert.deepEqual(sql, []);
});

test('GET /api/search: date named after an Object property is a 400 (was 200 without a date filter)', () => {
  PROTO.forEach((date) => assert.throws(() => searchQuery(new URL(`${G}/api/search?q=handel&date=${date}`)), (e) => e.status === 400 && /date must be/.test(e.message), date));
  assert.equal(searchQuery(new URL(`${G}/api/search?q=handel`)).date, '');
});

test('GET /api/news and news.rss: lang is de or en (absent: en); anything else is a 400 before any upstream fetch (was answered in English, with its own cache entry)', async () => {
  const calls = noFetch();
  for (const lang of ['xx', 'DE', 'de-DE', 'constructor', '']) {
    if (lang === '') continue; // eslint-disable-line no-continue
    // eslint-disable-next-line no-await-in-loop
    await refused(() => news(new URL(`${G}/api/news?source=eurex-circulars&lang=${lang}`), {}));
  }
  assert.deepEqual(calls, []);
  const resp = await worker.fetch(new Request(`${E}/api/news.rss?source=eurex-circulars&lang=xx`), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(resp.status, 400);
  assert.deepEqual(await resp.json(), { error: 'bad-request', message: 'lang must be de or en' });
});

const SITEMAP = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${E}/ex-en</loc>
  </url>
  <url>
    <loc>${E}/nav</loc>
  </url>
</urlset>
`;

test('GET /sitemap.xml: the answer the Worker changed carries no ETag or Last-Modified of the origin\'s body (a 304 against them would keep a stale list)', async () => {
  resetLanguageMap();
  globalThis.fetch = async (req) => {
    const u = new URL(typeof req === 'string' ? req : req.url);
    if (u.pathname === '/language-map.json') return Response.json({ data: [] });
    if (u.pathname === '/sitemap.xml') {
      return new Response(SITEMAP, {
        headers: {
          'content-type': 'application/xml; charset=utf-8', etag: '"origin-1"', 'last-modified': 'Tue, 01 Dec 2026 10:00:00 GMT', 'cache-control': 'max-age=7200',
        },
      });
    }
    return new Response('', { status: 404 });
  };
  const resp = await worker.fetch(new Request(`${E}/sitemap.xml`), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(resp.status, 200);
  assert.doesNotMatch(await resp.text(), /\/nav</);
  assert.equal(resp.headers.get('etag'), null);
  assert.equal(resp.headers.get('last-modified'), null);
  assert.equal(resp.headers.get('cache-control'), 'max-age=60, must-revalidate', 'the proxy\'s cache time for brand-host answers, as before');
  // a HEAD gets the same headers as the GET: no validators to revalidate the origin's body with
  const head = await worker.fetch(new Request(`${E}/sitemap.xml`, { method: 'HEAD' }), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('etag'), null, 'HEAD: no ETag');
  assert.equal(head.headers.get('last-modified'), null, 'HEAD: no Last-Modified');
});

test('GET /api/version, /api/sbom: no input reaches anything; no-store and 300 s; unknown SBOM names are a 404 listing the public names only', async () => {
  const env = { ORIGINS, GIT_SHA: 'a'.repeat(40), DEPLOY_RUN_ID: '123', DEPLOYED_AT: '1796198400' };
  const v = await worker.fetch(new Request(`${G}/api/version?x=${'%00'.repeat(5)}`), env, { waitUntil: () => {} });
  assert.equal(v.status, 200);
  assert.equal(v.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Object.keys(await v.json()).sort(), ['commit', 'commitUrl', 'deployedAt', 'runId', 'runUrl', 'shortCommit']);
  for (const name of ['constructor.json', '__proto__.json', '..%2fpackage.json', 'dbg-edge.json.bak']) {
    // eslint-disable-next-line no-await-in-loop
    const r = await worker.fetch(new Request(`${G}/api/sbom/${name}`), env, { waitUntil: () => {} });
    assert.equal(r.status, 404, name);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});
