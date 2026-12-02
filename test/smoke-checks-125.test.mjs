/* order 125: readiness lines for the public copies (/api/docs, /api/docs.md, /api/types/, /api/examples/nextjs) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyProblems } from '../tools/smoke/checks.mjs';

const h = (o) => new Headers(o);

test('copyProblems: 200, the content type, an ETag where asked, and the text it must contain', () => {
  const html = h({ 'content-type': 'text/html; charset=utf-8', etag: 'W/"x"', 'cache-control': 'public, max-age=300, no-transform' });
  assert.deepEqual(copyProblems(200, html, '<h1 id="a">Data APIs of the showcase</h1>', { type: 'text/html', etag: true, contains: 'Data APIs of the showcase' }), []);
  assert.deepEqual(copyProblems(200, h({ 'content-type': 'text/html' }), '<h1>Data APIs of the showcase</h1>', { type: 'text/html', etag: true, contains: 'Data APIs' }), ['no ETag']);
  assert.deepEqual(copyProblems(404, html, '', { type: 'text/html' }), ['HTTP 404']);
  assert.deepEqual(copyProblems(200, h({ 'content-type': 'application/json' }), '{}', { type: 'text/markdown' }), ['content-type application/json, want text/markdown']);
  assert.deepEqual(copyProblems(200, h({ 'content-type': 'text/plain; charset=utf-8', etag: 'W/"y"' }), 'export type Query = {', { type: 'text/plain', contains: 'export interface paths' }), ['does not contain "export interface paths"']);
});
