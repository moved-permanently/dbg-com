/* order 95: graphql-js is evaluated only when /api/graphql is asked, not at every Worker start */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../tools/workers/dbg-edge/src/${path}`, import.meta.url), 'utf8');
const staticImports = (src) => [...src.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]);

test('the Worker\'s modules do not import the GraphQL engine statically; the route imports it on demand', () => {
  const engine = ['./graphql.js', './graphql-schema.js', './api/graphql.js', './api/graphql-schema.js', 'graphql'];
  ['index.js', 'api/index.js'].forEach((file) => {
    const found = staticImports(read(file)).filter((p) => engine.includes(p));
    assert.deepEqual(found, [], `${file} imports ${found.join(', ')} at startup`);
  });
  assert.match(read('api/index.js'), /import\('\.\/graphql\.js'\)/, 'the GraphQL route loads the engine on demand');
});

test('the SDL is a module of its own without graphql-js, so GET /api/graphql/schema needs no engine', async () => {
  const sdl = read('api/graphql-sdl.js');
  assert.deepEqual(staticImports(sdl), []);
  const { SCHEMA_SDL } = await import('../tools/workers/dbg-edge/src/api/graphql-sdl.js');
  assert.match(SCHEMA_SDL, /^type Query \{/m);
  const { SCHEMA_SDL: fromSchema } = await import('../tools/workers/dbg-edge/src/api/graphql-schema.js');
  assert.equal(fromSchema, SCHEMA_SDL, 'graphql-schema.js builds the schema from the same SDL');
});
