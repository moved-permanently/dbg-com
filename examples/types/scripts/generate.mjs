/**
 * Generates the TypeScript types of the showcase's public API (order 121) from the Worker's own
 * sources, so they never depend on a deploy or the network:
 *   openapi.json + api.d.ts      from tools/workers/dbg-edge/src/api/openapi.js (openapi-typescript)
 *   schema.graphql + graphql.d.ts from tools/workers/dbg-edge/src/api/graphql-sdl.js (graphql-codegen)
 * node scripts/generate.mjs          writes the four files
 * node scripts/generate.mjs --check  writes nothing; exits 1 when a committed file differs (CI)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import openapiTS, { astToString } from 'openapi-typescript';
import { generate } from '@graphql-codegen/cli';
import { OPENAPI } from '../../../tools/workers/dbg-edge/src/api/openapi.js';
import { SCHEMA_SDL } from '../../../tools/workers/dbg-edge/src/api/graphql-sdl.js';
import {
  sourceHash, openapiSource, header,
} from './hash.mjs';

const require = createRequire(import.meta.url);
const version = (name) => require(`${name}/package.json`).version;
const out = (name) => new URL(`../${name}`, import.meta.url);

async function files() {
  const spec = openapiSource(OPENAPI);
  const api = astToString(await openapiTS(JSON.parse(spec), { alphabetize: false }));
  const [gql] = await generate({
    schema: SCHEMA_SDL,
    generates: {
      'graphql.d.ts': {
        plugins: ['typescript'],
        config: { enumsAsTypes: true, skipTypename: true, scalars: { ID: 'string' } },
      },
    },
    silent: true,
  }, false);
  return {
    'openapi.json': spec,
    'api.d.ts': `${header({ from: 'tools/workers/dbg-edge/src/api/openapi.js', hash: sourceHash(spec), tool: `openapi-typescript ${version('openapi-typescript')}` })}\n${api}`,
    'schema.graphql': SCHEMA_SDL,
    'graphql.d.ts': `${header({ from: 'tools/workers/dbg-edge/src/api/graphql-sdl.js', hash: sourceHash(SCHEMA_SDL), tool: `@graphql-codegen/typescript ${version('@graphql-codegen/typescript')}` })}\n${gql.content}`,
  };
}

const check = process.argv.includes('--check');
const wanted = await files();
const stale = Object.entries(wanted).filter(([name, text]) => {
  let have = null;
  try {
    have = readFileSync(out(name), 'utf8');
  } catch { /* missing */ }
  return have !== text;
}).map(([name]) => name);

if (check) {
  if (stale.length) {
    console.error(`The types are out of date: ${stale.join(', ')}. Run npm run types and commit the result.`);
    process.exit(1);
  }
  console.log('The types match the API description and the schema.');
} else {
  Object.entries(wanted).forEach(([name, text]) => writeFileSync(out(name), text));
  console.log(`Written: ${Object.keys(wanted).join(', ')}${stale.length ? ` (changed: ${stale.join(', ')})` : ' (unchanged)'}`);
}
