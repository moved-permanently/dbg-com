/* order 132: the SBOMs served read-only at /api/sbom and /api/sbom/{name}.json */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { FOLDERS } from '../tools/sbom/sbom-core.mjs';
import { smokePlan, answerProblems } from '../tools/health/api-smoke-core.mjs';
import { sbomProblems } from '../tools/smoke/checks.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const get = (path, headers = {}, method = 'GET', host = 'deutsche-boerse.goeslive.today') => worker.fetch(new Request(`https://${host}${path}`, { headers, method }), { ORIGINS }, { waitUntil: () => {} });

test('GET /api/sbom: an index page without scripts, the three files, every component with version and licence, the licence summary; ETag', async () => {
  const res = await get('/api/sbom');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=300, no-transform');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.ok(res.headers.get('etag'));
  const html = await res.text();
  assert.ok(!/<script/i.test(html));
  FOLDERS.forEach((f) => assert.ok(html.includes(`href="/api/sbom/${f.name}.json"`), f.name));
  assert.match(html, /<td>graphql<\/td>\s*<td>17\.1\.0<\/td>\s*<td>MIT<\/td>/);
  assert.match(html, /LGPL-3\.0-or-later/);
  assert.match(html, /libvips/, 'what the flagged packages are for');
  assert.equal((await get('/api/sbom', { 'if-none-match': res.headers.get('etag') })).status, 304);
  assert.equal((await get('/api/sbom/', {}, 'GET', 'eurex.goeslive.today')).status, 200, 'on both hosts, with a trailing slash');
});

test('GET /api/sbom/{name}.json: the committed CycloneDX file as it is, with ETag and 304; HEAD', async () => {
  for (const f of FOLDERS) {
    /* eslint-disable no-await-in-loop */
    const res = await get(`/api/sbom/${f.name}.json`);
    assert.equal(res.status, 200, f.name);
    assert.match(res.headers.get('content-type'), /^application\/vnd\.cyclonedx\+json/);
    assert.match(res.headers.get('access-control-allow-origin'), /\*/);
    assert.equal(await res.text(), read(`tools/sbom/${f.name}.cdx.json`));
    const etag = res.headers.get('etag');
    assert.match(etag, /^W\/"/);
    assert.equal((await get(`/api/sbom/${f.name}.json`, { 'if-none-match': etag })).status, 304);
    /* eslint-enable no-await-in-loop */
  }
  const head = await get('/api/sbom/dbg-edge.json', {}, 'HEAD');
  assert.equal(head.status, 200);
});

test('only the listed names are served', async () => {
  for (const p of ['/api/sbom/other.json', '/api/sbom/site', '/api/sbom/site.cdx.json', '/api/sbom/constructor.json', '/api/sbom/__proto__.json',
    '/api/sbom/toString.json', '/api/sbom/..%2Fdocs-bundle.json', '/api/sbom/../index.json', '/api/sbom/site.json/x', '/api/sbom/%E0.json']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await get(p);
    assert.equal(res.status, 404, p);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await res.json()).error, 'not-found', p);
  }
});

test('the OpenAPI describes them under docs, with the names as an enum; public routes; the nightly smoke picks them up', () => {
  ['GET /api/sbom', 'GET /api/sbom/{name}.json'].forEach((r) => assert.ok(PUBLIC_ROUTES.includes(r), r));
  const index = OPENAPI.paths['/api/sbom'].get;
  const file = OPENAPI.paths['/api/sbom/{name}.json'].get;
  assert.deepEqual([index.tags, file.tags], [['docs'], ['docs']]);
  assert.ok(index.responses[200].content['text/html']);
  assert.ok(index.responses[304] && file.responses[304]);
  assert.ok(file.responses[200].content['application/vnd.cyclonedx+json']);
  assert.ok(file.responses[404]);
  assert.deepEqual(file.parameters[0].schema.enum, FOLDERS.map((f) => f.name));
  const plan = smokePlan(OPENAPI);
  assert.equal(plan.find((p) => p.path === '/api/sbom').kind, 'html');
  const entry = plan.find((p) => p.path === '/api/sbom/{name}.json');
  assert.deepEqual([entry.kind, entry.url], ['json', '/api/sbom/nextjs-headless.json']);
  const text = read('tools/sbom/nextjs-headless.cdx.json');
  assert.deepEqual(answerProblems(OPENAPI, entry, { status: 200, type: 'application/vnd.cyclonedx+json', text }), []);
  assert.notDeepEqual(answerProblems(OPENAPI, entry, { status: 200, type: 'application/vnd.cyclonedx+json', text: '{"bomFormat":"SPDX"}' }), []);
});

test('sbomProblems (readiness): a CycloneDX file with components and its source hash', () => {
  const text = read('tools/sbom/nextjs-headless.cdx.json');
  assert.deepEqual(sbomProblems(text).problems, []);
  assert.ok(sbomProblems(text).components > 20);
  assert.deepEqual(sbomProblems('nope').problems, ['not JSON']);
  assert.deepEqual(sbomProblems('{"bomFormat":"SPDX","components":[]}').problems, ['bomFormat SPDX, want CycloneDX', 'no components', 'no source hash']);
});
