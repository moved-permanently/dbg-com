/* order 136: the plain Node.js example (examples/node-digest): its public source view (/api/examples/node/) and its wiring */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { NODE_EXAMPLE_FILES, nodeExampleRepoPath, docsHash } from '../tools/workers/dbg-edge/scripts/docs-source.mjs';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { smokePlan } from '../tools/health/api-smoke-core.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const get = (path, headers = {}) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, { headers }), { ORIGINS }, { waitUntil: () => {} });
const href = (f) => `/api/examples/node/${f.split('/').map(encodeURIComponent).join('/')}`;

test('NODE_EXAMPLE_FILES: the script, its library, package.json, README, tests and the CI workflow; each exists', () => {
  assert.deepEqual(NODE_EXAMPLE_FILES, [
    'digest.mjs', 'lib/client.mjs', 'lib/digest.mjs', 'package.json', 'README.md',
    'test/client.test.mjs', 'test/digest.test.mjs', 'test/cli.test.mjs', 'test/live.test.mjs',
    '.github/workflows/node-digest.yaml',
  ]);
  assert.equal(nodeExampleRepoPath('lib/client.mjs'), 'examples/node-digest/lib/client.mjs');
  assert.equal(nodeExampleRepoPath('.github/workflows/node-digest.yaml'), '.github/workflows/node-digest.yaml');
  NODE_EXAMPLE_FILES.forEach((f) => assert.ok(read(nodeExampleRepoPath(f)).length > 0, f));
});

test('docsHash covers the Node.js example\'s files', () => {
  const sources = {
    readme: 'r', api: 'a', graphql: 'g', example: {}, node: { 'digest.mjs': 'x' },
  };
  assert.notEqual(docsHash(sources), docsHash({ ...sources, node: { 'digest.mjs': 'y' } }));
});

test('GET /api/examples/node: an index without scripts linking every file; each file as text, with ETag; nothing else', async () => {
  const index = await get('/api/examples/node');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.equal(index.headers.get('cache-control'), 'public, max-age=300, no-transform');
  const html = await index.text();
  assert.ok(!/<script/i.test(html));
  NODE_EXAMPLE_FILES.forEach((f) => assert.ok(html.includes(`href="${href(f)}"`), f));
  assert.match(html, /<h1>The Node\.js example's source<\/h1>/);
  assert.match(html, /href="\/api\/examples\/nextjs"/, 'next to the Next.js example');
  for (const f of ['digest.mjs', 'lib/client.mjs', 'README.md', '.github/workflows/node-digest.yaml']) {
    /* eslint-disable no-await-in-loop */
    const res = await get(href(f));
    assert.equal(res.status, 200, f);
    assert.match(res.headers.get('content-type'), /^text\/plain; charset=utf-8/);
    assert.equal(await res.text(), read(nodeExampleRepoPath(f)), f);
    /* eslint-enable no-await-in-loop */
  }
  // (a path with ../ is resolved by the URL parser before the Worker sees it: ../nextjs/x is the
  // Next.js example's public file, so only names that stay under /api/examples/node/ are tried)
  for (const f of ['test/fixtures/press-en.json', 'package-lock.json', 'lib%2F..%2F..%2Fsrc%2Findex.js', 'out/digest.html']) {
    assert.equal((await get(`/api/examples/node/${f}`)).status, 404, f); // eslint-disable-line no-await-in-loop
  }
  const etag = (await get(href('lib/digest.mjs'))).headers.get('etag');
  assert.equal((await get(href('lib/digest.mjs'), { 'if-none-match': etag })).status, 304);
});

test('the OpenAPI describes them under docs, public routes, and the nightly smoke picks the index up', () => {
  ['GET /api/examples/node', 'GET /api/examples/node/{file}'].forEach((r) => assert.ok(PUBLIC_ROUTES.includes(r), r));
  assert.deepEqual(OPENAPI.paths['/api/examples/node/{file}'].get.parameters[0].schema.enum, NODE_EXAMPLE_FILES);
  assert.deepEqual(OPENAPI.paths['/api/examples/node'].get.tags, ['docs']);
  assert.ok(smokePlan(OPENAPI).some((p) => p.path === '/api/examples/node' && p.kind === 'html'));
});

test('the example: Node.js 24, no dependencies, tests in its folder; CI runs them on changes to it, no deploy; tsc checks its JSDoc types', () => {
  const pkg = JSON.parse(read('examples/node-digest/package.json'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.engines.node, '>=24');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.match(pkg.scripts.test, /node --test/);
  assert.ok(!existsSync(new URL('../examples/node-digest/package-lock.json', import.meta.url)), 'nothing to lock');
  assert.match(read('examples/node-digest/.gitignore'), /^out\/$/m);
  assert.match(read('examples/node-digest/.gitignore'), /^\.digest-cache\.json$/m);
  const ci = read('.github/workflows/node-digest.yaml');
  assert.match(ci, /paths:\n\s+- 'examples\/node-digest\/\*\*'/);
  assert.match(ci, /permissions:\n\s+contents: read/);
  assert.match(ci, /node-version: 24/);
  assert.match(ci, /working-directory: examples\/node-digest/);
  assert.match(ci, /run: npm test/);
  assert.doesNotMatch(ci, /secrets\.|wrangler|deploy|DIGEST_LIVE/i);
  const types = read('.github/workflows/api-types.yaml');
  assert.match(types, /'examples\/node-digest\/lib\/\*\*'/);
  assert.match(types, /\.\.\/node-digest\/lib\/client\.mjs \.\.\/node-digest\/lib\/digest\.mjs/);
  ['lib/client.mjs', 'lib/digest.mjs'].forEach((f) => assert.match(read(`examples/node-digest/${f}`), /import\('\.\.\/\.\.\/types\/api\.d\.ts'\)/, f));
});

test('the demo-check workflow names the demo in the first week of January 2027', () => {
  const y = read('.github/workflows/demo-check.yaml');
  assert.doesNotMatch(y, /9 December/);
  assert.match(y, /first week of January 2027/);
});
