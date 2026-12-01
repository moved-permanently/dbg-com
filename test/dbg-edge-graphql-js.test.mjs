/* order 91: the GraphQL endpoint on graphql-js (the reference implementation), schema in SDL */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// graphql-js is installed in the Worker's folder: the test reaches it through the Worker's modules
import {
  execute, LIMITS, limitErrors, GRAPHQL_VERSION,
} from '../tools/workers/dbg-edge/src/api/graphql.js';
import { schema, SCHEMA_SDL, resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const INDEX = {
  body: { items: [{ path: '/dbg-de/x', title: 'X', lang: 'de', brand: 'dbg', url: 'https://deutsche-boerse.goeslive.today/dbg-de/x', lastModified: 1796000000 }] },
  meta: {},
};
function stub() {
  const calls = [];
  return {
    calls,
    call: async (path) => {
      calls.push(path);
      return path.startsWith('/api/search-index.json') ? { status: 200, ...INDEX } : { status: 200, body: { items: [], total: 0 }, meta: {} };
    },
  };
}
const run = (query, s, variables) => execute({ query, variables }, { resolvers, call: s.call });
const rulesErrors = (query, variables = {}, limits = LIMITS) => limitErrors(query, variables, limits);

test('the Worker pins graphql-js exactly, and both workflows install it before testing and deploying', () => {
  const pkg = JSON.parse(read('tools/workers/dbg-edge/package.json'));
  assert.match(pkg.dependencies.graphql, /^\d+\.\d+\.\d+$/, 'an exact version, no range');
  const lock = JSON.parse(read('tools/workers/dbg-edge/package-lock.json'));
  assert.equal(lock.packages['node_modules/graphql'].version, pkg.dependencies.graphql);
  assert.equal(GRAPHQL_VERSION, pkg.dependencies.graphql, 'the Worker runs the pinned version');
  const deploy = read('.github/workflows/deploy-dbg-edge.yaml');
  const ci = deploy.indexOf('npm ci');
  // the wrangler version is pinned since order 96
  assert.ok(ci > 0 && ci < deploy.search(/wrangler@[\d.]+ deploy/), 'npm ci before wrangler deploy');
  assert.ok(deploy.indexOf('npm ci') < deploy.indexOf("node --test 'test/dbg-edge"), 'the test job installs too');
  const main = read('.github/workflows/main.yaml');
  assert.ok(main.includes('tools/workers/dbg-edge') && main.indexOf('tools/workers/dbg-edge') < main.indexOf('npm test'));
  assert.match(read('.gitignore'), /tools\/workers\/dbg-edge\/node_modules/);
});

test('the schema is SDL built by graphql-js, the same types as before', () => {
  assert.equal(schema.constructor.name, 'GraphQLSchema');
  assert.match(SCHEMA_SDL, /^"""/m, 'written as SDL with descriptions');
  ['Query', 'PageList', 'Page', 'NewsList', 'NewsItem', 'InstrumentList', 'Instrument', 'Meta', 'Brand', 'Lang', 'NewsSource', 'InstrumentSort']
    .forEach((t) => assert.ok(schema.getType(t), t));
  assert.ok(schema.getQueryType().getFields().pages.args.some((a) => a.name === 'limit'));
  assert.equal(schema.getMutationType(), undefined, 'read-only: no mutations');
});

test('the endpoint runs on graphql-js: its syntax errors, its validation, its execution', async () => {
  const s = stub();
  assert.equal((await run('{ pages( }', s)).errors[0].message, 'Syntax Error: Expected Name, found "}".');
  const defaults = await run('{ __type(name: "Query") { fields { name args { name defaultValue } } } }', s);
  const pageArgs = defaults.data.__type.fields.find((f) => f.name === 'pages').args;
  assert.equal(pageArgs.find((a) => a.name === 'limit').defaultValue, '20', 'the SDL default, by introspection');
  const r = await run(`query Q($n: Int = 1) {
    first: pages(limit: $n) { total ...P }
    ... on Query { __typename }
  }
  fragment P on PageList { items { path } }`, s);
  assert.equal(r.errors, undefined);
  assert.deepEqual(r.data, { first: { total: 1, items: [{ path: '/dbg-de/x' }] }, __typename: 'Query' });
  const skipped = await run('{ pages @skip(if: true) { total } news @include(if: false) { items { title } } }', s);
  assert.deepEqual(skipped.data, {});
});

test('limitErrors: depth, root fields, cost and limit maximums as graphql-js validation rules', () => {
  assert.deepEqual(rulesErrors('{ pages(limit: 5) { items { path } } }'), []);
  // depth: the schema has no cycles (at most 3 deep), so the rule is shown with a lower limit
  assert.match(rulesErrors('{ pages { items { path } } }', {}, { ...LIMITS, depth: 2 }).join(), /depth 3, more than 2/);
  assert.deepEqual(rulesErrors('{ pages { items { path } } }', {}, { ...LIMITS, depth: 3 }), []);
  assert.deepEqual(rulesErrors('{ __schema { types { fields { type { ofType { ofType { ofType { name } } } } } } } }'), [], 'introspection does not count');
  const tooMany = `{ ${[...Array(LIMITS.rootFields + 1).keys()].map((i) => `p${i}: pages(limit: 1) { total }`).join(' ')} }`;
  assert.match(rulesErrors(tooMany).join(), /root fields/);
  const costly = `{ ${[...Array(LIMITS.rootFields).keys()].map((i) => `i${i}: instruments(limit: 100) { total }`).join(' ')} }`;
  assert.match(rulesErrors(costly).join(), /cost/);
  assert.match(rulesErrors('{ pages(limit: 1000) { total } }').join(), /the limit is 100 \(found 1000\)/);
  assert.match(rulesErrors('mutation { pages { total } }').join(), /read-only/);
});

test('the limit rules see variable values: a limit or cost through a variable is checked too', () => {
  const q = 'query ($n: Int) { pages(limit: $n) { total } }';
  assert.deepEqual(rulesErrors(q, { n: 5 }), []);
  assert.match(rulesErrors(q, { n: 1000 }).join(), /the limit is 100 \(found 1000\)/);
  const costly = `query ($n: Int = 100) { ${[...Array(LIMITS.rootFields).keys()].map((i) => `i${i}: instruments(limit: $n) { total }`).join(' ')} }`;
  assert.match(rulesErrors(costly).join(), /cost/, 'the variable default counts');
  assert.deepEqual(rulesErrors(costly, { n: 10 }), []);
  // fragments at the root count like fields
  const viaFragment = `{ ...R } fragment R on Query { ${[...Array(LIMITS.rootFields + 1).keys()].map((i) => `p${i}: pages(limit: 1) { total }`).join(' ')} }`;
  assert.match(rulesErrors(viaFragment).join(), /root fields/);
});

test('the hand-written parser and executor are gone', () => {
  const src = read('tools/workers/dbg-edge/src/api/graphql.js');
  assert.match(src, /from 'graphql'/);
  assert.doesNotMatch(src, /function parse\(|Syntax Error: /);
});
