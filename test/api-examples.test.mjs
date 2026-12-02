/* order 125: a read-only view of the headless example's source (/api/examples/nextjs/) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { EXAMPLE_FILES, docsHash } from '../tools/workers/dbg-edge/scripts/docs-source.mjs';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const repoPath = (file) => (file.startsWith('.github/') ? file : `examples/nextjs-headless/${file}`);
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const get = (path, headers = {}) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, { headers }), { ORIGINS }, { waitUntil: () => {} });

test('EXAMPLE_FILES: the files that show how the example is built (data layer, pages, build, deploy, tests); no lockfile', () => {
  assert.deepEqual(EXAMPLE_FILES, [
    'lib/api.mjs', 'lib/map.mjs', 'lib/headers.mjs',
    'app/layout.js', 'app/page.js', 'app/press/[lang]/page.js', 'app/instrument/[isin]/page.js', 'app/page-json/page.js', 'app/search/page.js', 'app/robots.js',
    'components/Nodes.js', 'components/SearchClient.js', 'next.config.mjs', 'scripts/headers.mjs', 'package.json', 'wrangler.toml',
    'test/map.test.mjs', 'test/headers.test.mjs',
    '.github/workflows/headless-example.yaml',
  ]);
  EXAMPLE_FILES.forEach((f) => assert.ok(read(repoPath(f)).length > 0, f));
});

test('docsHash covers the example\'s files too', () => {
  const sources = {
    readme: 'r', api: 'a', graphql: 'g', example: { 'lib/map.mjs': 'x' },
  };
  assert.notEqual(docsHash(sources), docsHash({ ...sources, example: { 'lib/map.mjs': 'y' } }));
  assert.equal(docsHash(sources), docsHash({ ...sources, example: { 'lib/map.mjs': 'x' } }));
});

test('GET /api/examples/nextjs: an index page with every file and the built site; each file as text, with ETag', async () => {
  const index = await get('/api/examples/nextjs');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.match(index.headers.get('cache-control'), /^public, max-age=300, no-transform$/);
  assert.ok(index.headers.get('etag'));
  const html = await index.text();
  EXAMPLE_FILES.forEach((f) => assert.ok(html.includes(`href="/api/examples/nextjs/${f.split('/').map(encodeURIComponent).join('/')}"`), f));
  assert.match(html, /href="https:\/\/dbg-nextjs\.goeslive\.today\/"/);
  assert.ok(!/<script/i.test(html));
  for (const f of ['lib/map.mjs', 'app/press/[lang]/page.js', '.github/workflows/headless-example.yaml', 'wrangler.toml']) {
    /* eslint-disable no-await-in-loop */
    const res = await get(`/api/examples/nextjs/${f.split('/').map(encodeURIComponent).join('/')}`);
    assert.equal(res.status, 200, f);
    assert.match(res.headers.get('content-type'), /^text\/plain; charset=utf-8/);
    assert.equal(await res.text(), read(repoPath(f)), f);
    /* eslint-enable no-await-in-loop */
  }
  assert.equal((await get('/api/examples/nextjs/app/press/[lang]/page.js')).status, 200, 'brackets unencoded too');
  assert.equal((await get('/api/examples/nextjs/package-lock.json')).status, 404);
  assert.equal((await get('/api/examples/nextjs/../../src/index.js')).status, 404);
  const etag = (await get('/api/examples/nextjs/lib/map.mjs')).headers.get('etag');
  assert.equal((await get('/api/examples/nextjs/lib/map.mjs', { 'if-none-match': etag })).status, 304);
});

test('the OpenAPI describes them, and they are public routes', () => {
  ['GET /api/examples/nextjs', 'GET /api/examples/nextjs/{file}'].forEach((r) => assert.ok(PUBLIC_ROUTES.includes(r), r));
  assert.deepEqual(OPENAPI.paths['/api/examples/nextjs/{file}'].get.parameters[0].schema.enum, EXAMPLE_FILES);
  assert.ok(OPENAPI.paths['/api/examples/nextjs'].get.responses[200].content['text/html']);
});
