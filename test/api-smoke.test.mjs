/* order 125: the nightly API smoke test (tools/health/api-smoke.mjs): its pure parts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  schemaErrors, smokePlan, graphqlQueries, answerProblems, graphqlProblems,
} from '../tools/health/api-smoke-core.mjs';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { endpointGroups } from '../blocks/api-index/api-index-core.js';

const page = readFileSync(new URL('./fixtures/pages/dbg-en-demo-api.plain.html', import.meta.url), 'utf8');

test('smokePlan: every GET with the example address the API page shows, its expected kind and JSON schema', () => {
  const plan = smokePlan(OPENAPI);
  const shown = endpointGroups(OPENAPI).flatMap((g) => g.endpoints).filter((e) => e.example);
  assert.deepEqual(plan.map((p) => p.url), shown.map((e) => e.example), 'the same addresses, in the same order');
  assert.ok(plan.every((p) => p.method === 'GET'));
  const news = plan.find((p) => p.path === '/api/news');
  assert.deepEqual([news.kind, news.schema.$ref], ['json', '#/components/schemas/NewsList']);
  assert.equal(plan.find((p) => p.path === '/api/news.rss').kind, 'rss');
  assert.equal(plan.find((p) => p.path === '/api/changes.atom').kind, 'atom');
  assert.equal(plan.find((p) => p.path === '/api/docs').kind, 'html');
  assert.equal(plan.find((p) => p.path === '/api/graphql/schema').kind, 'text');
  assert.ok(!plan.some((p) => /[?&](nocache|cb|_)=/.test(p.url)), 'nothing that forces a fresh www read');
});

test('schemaErrors: the description\'s JSON Schema subset ($ref, types, required, additionalProperties, enum, anyOf, items)', () => {
  const ok = { items: [{ source: 'dbg-press', title: 'T', tags: [] }], total: 1, more: false, meta: { source: 's', asOf: null, delayMinutes: null, mock: false, tookMs: 3 } };
  assert.deepEqual(schemaErrors(OPENAPI, { $ref: '#/components/schemas/NewsList' }, ok), []);
  assert.deepEqual(schemaErrors(OPENAPI, { $ref: '#/components/schemas/NewsList' }, { ...ok, items: [{ title: 'T' }] }).slice(0, 2), ['$.items[0]: missing source', '$.items[0]: missing tags']);
  assert.match(schemaErrors(OPENAPI, { $ref: '#/components/schemas/NewsList' }, { ...ok, extra: 1 }).join(), /\$: unexpected extra/);
  assert.match(schemaErrors(OPENAPI, { type: 'integer' }, 'x').join(), /string, want integer/);
  assert.match(schemaErrors(OPENAPI, { $ref: '#/components/schemas/Nope' }, {}).join(), /unknown \$ref/);
});

test('graphqlQueries: the queries of the graphql-example block on the published API page', () => {
  const queries = graphqlQueries(page);
  assert.equal(queries.length, 3);
  assert.match(queries[0].title, /structured blocks/);
  assert.match(queries[0].query, /^\{\n {2}page\(path: "\/dbg-en\/about-us\/deutsche-boerse-group"\)/);
  assert.match(queries[2].query, /instrument\(isin: "DE0005810055"\)/);
  assert.deepEqual(graphqlQueries('<p>no block</p>'), []);
});

test('answerProblems: 200 and the documented shape, per kind', () => {
  const news = { kind: 'json', schema: { $ref: '#/components/schemas/NewsList' } };
  const body = JSON.stringify({ items: [], total: 0, more: false, meta: { source: 's', asOf: null, delayMinutes: null, mock: false, tookMs: 1 } });
  assert.deepEqual(answerProblems(OPENAPI, news, { status: 200, type: 'application/json', text: body }), []);
  assert.deepEqual(answerProblems(OPENAPI, news, { status: 502, type: 'application/json', text: '{"error":"upstream"}' }), ['HTTP 502']);
  assert.deepEqual(answerProblems(OPENAPI, news, { status: 200, type: 'text/html', text: '<html>' }), ['content-type text/html, want application/json']);
  assert.deepEqual(answerProblems(OPENAPI, news, { status: 200, type: 'application/json', text: '{' }), ['not JSON']);
  assert.match(answerProblems(OPENAPI, news, { status: 200, type: 'application/json', text: '{"items":3}' }).join(), /\$\.items: integer, want array/);
  assert.deepEqual(answerProblems(OPENAPI, { kind: 'rss' }, { status: 200, type: 'application/rss+xml', text: '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>' }), []);
  assert.deepEqual(answerProblems(OPENAPI, { kind: 'atom' }, { status: 200, type: 'application/atom+xml', text: '<feed xmlns="x"></feed>' }), ['no Atom <feed> with an <id>']);
  assert.deepEqual(answerProblems(OPENAPI, { kind: 'html' }, { status: 200, type: 'text/html; charset=utf-8', text: '<!doctype html><html><body><h1>x</h1></body></html>' }), []);
  assert.deepEqual(answerProblems(OPENAPI, { kind: 'text' }, { status: 200, type: 'text/plain', text: '' }), ['empty body']);
});

test('graphqlProblems: 200, data and no errors', () => {
  assert.deepEqual(graphqlProblems({ status: 200, body: { data: { page: { title: 'x' } } } }), []);
  assert.deepEqual(graphqlProblems({ status: 200, body: { data: { page: null }, errors: [{ message: 'upstream' }] } }), ['errors: upstream']);
  assert.deepEqual(graphqlProblems({ status: 400, body: { errors: [{ message: 'nope' }] } }), ['HTTP 400', 'errors: nope']);
  assert.deepEqual(graphqlProblems({ status: 200, body: { data: { page: null } } }), ['data.page is null']);
});
