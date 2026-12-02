/* order 124: read-only public copies of docs/api/README.md (/api/docs) and the types (/api/types/) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  docsHash, rewriteLinks, docPage, EXAMPLE_FILES, NODE_EXAMPLE_FILES, nodeExampleRepoPath,
} from '../tools/workers/dbg-edge/scripts/docs-source.mjs';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// since order 125 the bundle holds the headless example's source too
const SOURCES = () => ({
  readme: read('docs/api/README.md'),
  api: read('examples/types/api.d.ts'),
  graphql: read('examples/types/graphql.d.ts'),
  example: Object.fromEntries(EXAMPLE_FILES.map((f) => [f, read(f.startsWith('.github/') ? f : `examples/nextjs-headless/${f}`)])),
  // since order 136 the plain Node.js example's too
  node: Object.fromEntries(NODE_EXAMPLE_FILES.map((f) => [f, read(nodeExampleRepoPath(f))])),
});
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const get = (path, headers = {}, method = 'GET') => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`, { method, headers }), { ORIGINS }, { waitUntil: () => {} });

test('docsHash and the committed bundle: the Worker serves the current README and types (else: npm run docs)', () => {
  const h = docsHash(SOURCES());
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, docsHash({ ...SOURCES(), readme: `${SOURCES().readme} ` }));
  const bundle = read('tools/workers/dbg-edge/src/api/docs-bundle.js');
  assert.equal(/^\/\/ source sha256 ([0-9a-f]{64})$/m.exec(bundle)?.[1], h, 'docs-bundle.js is older than the README or the types');
});

test('rewriteLinks: links to other repository files go to GitHub, the served ones to their public copies; anchors and absolute links stay', () => {
  assert.equal(rewriteLinks('<a href="../demo-day.md">x</a>'), '<a href="https://github.com/moved-permanently/dbg-com/blob/main/docs/demo-day.md">x</a>');
  assert.equal(rewriteLinks('<a href="../../examples/types/README.md">x</a>'), '<a href="https://github.com/moved-permanently/dbg-com/blob/main/examples/types/README.md">x</a>');
  assert.equal(rewriteLinks('<a href="../../examples/types/api.d.ts">x</a>'), '<a href="/api/types/api.d.ts">x</a>');
  assert.equal(rewriteLinks('<a href="#rate-limits">x</a>'), '<a href="#rate-limits">x</a>');
  assert.equal(rewriteLinks('<a href="https://www.aem.live/">x</a>'), '<a href="https://www.aem.live/">x</a>');
});

test('docPage: a whole HTML document, no scripts, a note that it is a read-only copy', () => {
  const html = docPage('<h1>Data APIs</h1><p>x</p>');
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Data APIs of the showcase \(read-only copy\)<\/title>/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /read-only copy of docs\/api\/README\.md/);
  assert.match(html, /href="\/api\/types\/api\.d\.ts"/);
  assert.ok(!/<script/i.test(html));
});

test('GET /api/docs: the README as HTML, with ETag, the API headers and 304; /api/docs.md the Markdown', async () => {
  const res = await get('/api/docs');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8/);
  // no-transform (found live): Cloudflare removes the ETag of HTML it changes on the way (the
  // zone's analytics beacon, email obfuscation); unchanged, the ETag reaches the client
  assert.match(res.headers.get('cache-control'), /^public, max-age=300, no-transform$/);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
  const etag = res.headers.get('etag');
  assert.match(etag, /^W\/"/);
  const html = await res.text();
  assert.match(html, /<h1[^>]*>Data APIs of the showcase/);
  assert.match(html, /<table>/, 'the tables rendered');
  assert.equal((await get('/api/docs', { 'if-none-match': etag })).status, 304);
  assert.equal((await get('/api/docs', {}, 'HEAD')).status, 200);
  const md = await get('/api/docs.md');
  assert.match(md.headers.get('content-type'), /^text\/markdown; charset=utf-8/);
  assert.equal(await md.text(), SOURCES().readme);
});

test('GET /api/types/{api.d.ts,graphql.d.ts}: the committed type files as text, with ETag; others 404 JSON', async () => {
  for (const [file, key] of [['api.d.ts', 'api'], ['graphql.d.ts', 'graphql']]) {
    /* eslint-disable no-await-in-loop */
    const res = await get(`/api/types/${file}`);
    assert.equal(res.status, 200, file);
    assert.match(res.headers.get('content-type'), /^text\/plain; charset=utf-8/);
    assert.ok(res.headers.get('etag'));
    assert.equal(await res.text(), SOURCES()[key]);
    /* eslint-enable no-await-in-loop */
  }
  const missing = await get('/api/types/../index.js');
  assert.equal(missing.status, 404);
  const other = await get('/api/types/x.d.ts');
  assert.equal(other.status, 404);
  assert.equal((await other.json()).error, 'not-found');
});

test('the OpenAPI describes the copies (tag docs), and they are public routes', () => {
  ['GET /api/docs', 'GET /api/docs.md', 'GET /api/types/{file}'].forEach((r) => assert.ok(PUBLIC_ROUTES.includes(r), r));
  assert.ok(OPENAPI.tags.some((t) => t.name === 'docs'));
  assert.ok(OPENAPI.paths['/api/docs'].get.responses[200].content['text/html']);
  assert.ok(OPENAPI.paths['/api/docs.md'].get.responses[200].content['text/markdown']);
  assert.deepEqual(OPENAPI.paths['/api/types/{file}'].get.parameters[0].schema.enum, ['api.d.ts', 'graphql.d.ts']);
});
