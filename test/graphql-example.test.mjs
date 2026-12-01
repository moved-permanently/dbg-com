import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  graphqlRequest, getPath, formatAnswer, timingLine, label, cleanQuery,
} from '../blocks/graphql-example/graphql-core.js';

// order 84: the demo block that runs example queries against /api/graphql

test('graphqlRequest: a POST of { query } as JSON to /api/graphql', () => {
  const r = graphqlRequest('{ pages(limit: 1) { total } }');
  assert.equal(r.path, '/api/graphql');
  assert.equal(r.init.method, 'POST');
  assert.equal(r.init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(r.init.body), { query: '{ pages(limit: 1) { total } }' });
});

test('getPath: the same query as a GET address', () => {
  assert.equal(getPath('{ pages(limit: 1) { total } }'), '/api/graphql?query=%7B+pages%28limit%3A+1%29+%7B+total+%7D+%7D');
});

test('cleanQuery: the authored query text without surrounding blank lines, inner indentation kept', () => {
  assert.equal(cleanQuery('\n\n  {\n    pages { total }\n  }\n\n'), '{\n  pages { total }\n}');
  assert.equal(cleanQuery(''), '');
});

test('formatAnswer: indented JSON, cut after maxLines with how many lines are left', () => {
  const body = { data: { items: [1, 2, 3, 4, 5] } };
  assert.deepEqual(formatAnswer(body, 100), { text: JSON.stringify(body, null, 2), more: 0 });
  const cut = formatAnswer(body, 4);
  assert.equal(cut.text.split('\n').length, 4);
  assert.equal(cut.more, JSON.stringify(body, null, 2).split('\n').length - 4);
});

test('timingLine and labels in the page language', () => {
  assert.equal(timingLine(123.6, 200, 'de'), 'Antwort in 124 ms (HTTP 200)');
  assert.equal(timingLine(80, 400, 'en'), 'Answer in 80 ms (HTTP 400)');
  assert.equal(label('run', 'de'), 'Erneut ausführen');
  assert.equal(label('run', 'en'), 'Run again');
  assert.equal(label('more', 'de', { n: 12 }), '… 12 weitere Zeilen');
  assert.equal(label('more', 'en', { n: 12 }), '… 12 more lines');
});
