/* order 122: the api-index block (the API overview on /dbg-en/demo/api) and the GraphQL examples' cost */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  endpointGroups, exampleHref, inlineParts, label,
} from '../blocks/api-index/api-index-core.js';
import { rateCost, timingLine } from '../blocks/graphql-example/graphql-core.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

test('endpointGroups: every operation of the description, grouped by its first tag in the order of the tags', () => {
  const groups = endpointGroups(OPENAPI);
  assert.deepEqual(groups.map((g) => g.tag), OPENAPI.tags.map((t) => t.name).filter((t) => groups.some((g) => g.tag === t)));
  const all = groups.flatMap((g) => g.endpoints);
  const count = Object.values(OPENAPI.paths).reduce((n, ops) => n + Object.keys(ops).filter((m) => ['get', 'post', 'put', 'delete', 'head'].includes(m)).length, 0);
  assert.equal(all.length, count, 'none left out');
  const news = all.find((e) => e.method === 'GET' && e.path === '/api/news');
  assert.equal(news.summary, OPENAPI.paths['/api/news'].get.summary);
  assert.deepEqual(news.parameters.map((p) => p.name), OPENAPI.paths['/api/news'].get.parameters.map((p) => p.name));
  assert.deepEqual(Object.keys(news.parameters[0]).sort(), ['description', 'example', 'in', 'name', 'required']);
  assert.equal(groups.find((g) => g.tag === 'news').description, OPENAPI.tags.find((t) => t.name === 'news').description);
  const post = all.find((e) => e.method === 'POST' && e.path === '/api/graphql');
  assert.equal(post.example, null, 'a link only for GET');
});

test('exampleHref: every GET gets a working address: path parameters from their examples, the operation\'s x-example, else its required parameters', () => {
  const gets = endpointGroups(OPENAPI).flatMap((g) => g.endpoints).filter((e) => e.method === 'GET');
  gets.forEach((e) => {
    assert.ok(e.example, e.path);
    assert.ok(!/[{}]/.test(e.example.replace(/%7B|%7D/gi, '')), `${e.path}: no {param} left (${e.example})`);
    assert.ok(e.example.startsWith('/api/'), e.example);
  });
  const byPath = Object.fromEntries(gets.map((e) => [e.path, e.example]));
  assert.equal(byPath['/api/market/index/{isin}'], '/api/market/index/DE0008469008');
  assert.equal(byPath['/api/content/{path}'], '/api/content/dbg-de/investor-relations', 'a path parameter with slashes stays readable');
  assert.equal(byPath['/api/news'], '/api/news?source=dbg-press&lang=en&limit=5');
  assert.equal(byPath['/api/graphql'], `/api/graphql?query=${encodeURIComponent('{ pages(limit: 1) { total } }').replace(/%20/g, '+')}`, 'the required query only (no operationName that the query lacks)');
  assert.equal(byPath['/api/archive'], '/api/archive?path=%2Fdbg-de%2Fdemo%2Fgeplante-veroeffentlichung');
  assert.equal(exampleHref('/api/x/{id}', [{ name: 'id', in: 'path', example: 'a b' }], null), '/api/x/a%20b');
  assert.equal(exampleHref('/api/x', [{ name: 'q', in: 'query', required: true, example: ['a', 'b'] }], null), '/api/x?q=a&q=b');
  assert.equal(exampleHref('/api/x', [], 'limit=3'), '/api/x?limit=3', 'x-example without the question mark');
});

test('inlineParts: `code` in descriptions as code, the rest as text (nothing as HTML)', () => {
  assert.deepEqual(inlineParts('Answers `{ "error": "x" }` with <b>care</b>'), [
    { text: 'Answers ' }, { code: '{ "error": "x" }' }, { text: ' with <b>care</b>' },
  ]);
  assert.deepEqual(inlineParts(''), []);
  assert.deepEqual(inlineParts('a `b'), [{ text: 'a `b' }], 'an unclosed backtick is text');
});

test('labels in the page language', () => {
  assert.equal(label('endpoints', 'en', { n: 19, groups: 6 }), '19 endpoints in 6 groups');
  assert.equal(label('endpoints', 'de-DE', { n: 19, groups: 6 }), '19 Endpunkte in 6 Gruppen');
  assert.equal(label('try', 'en'), 'Try it');
});

test('graphql-example: the cost from x-rate-limit next to the time', () => {
  assert.equal(rateCost('graphql; cost=11; counted'), 11);
  assert.equal(rateCost(null), null);
  assert.equal(timingLine(124.4, 200, 'en', 11), 'Answer in 124 ms (HTTP 200), cost 11');
  assert.equal(timingLine(124.4, 200, 'de', 11), 'Antwort in 124 ms (HTTP 200), Kosten 11');
  assert.equal(timingLine(124.4, 200, 'en'), 'Answer in 124 ms (HTTP 200)', 'without the header (another origin before the CORS change) as before');
});
