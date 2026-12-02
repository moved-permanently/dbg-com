# TypeScript types of the showcase's public API

Since order 121: types for frontend teams, generated from the Worker's own sources (not from the
live API, so they never depend on a deploy):

| File | From | Generator |
|---|---|---|
| `api.d.ts` | `tools/workers/dbg-edge/src/api/openapi.js` (served as `/api/openapi.json`) | openapi-typescript 7.13.0 |
| `graphql.d.ts` | `tools/workers/dbg-edge/src/api/graphql-sdl.js` (served as `/api/graphql/schema`) | @graphql-codegen/cli 8.0.0 with @graphql-codegen/typescript 7.0.1 |
| `openapi.json`, `schema.graphql` | the same sources, as the files the types were made from | |

The generators are pinned exactly in `package.json` and its lockfile (with TypeScript 5.9.3 and
graphql 17.1.0, the Worker's version). The folder is not served by the code bus (`.hlxignore`:
`examples/*`) and not part of the root lint.

## Use

```ts
import type { paths, components } from './api';
type NewsAnswer = paths['/api/news']['get']['responses'][200]['content']['application/json'];
type Structured = components['schemas']['Structured'];

import type { Query, PageContent, BlockEntry } from './graphql';
const entries: BlockEntry[] = page.content.items[0].entries;
```

From JavaScript (JSDoc), as the headless example does in `examples/nextjs-headless/lib/map.mjs`:

```js
/** @typedef {import('../../types/graphql.d.ts').Query} GraphqlQuery */
```

`api.d.ts` has `paths` (every route with its parameters and answers) and `components['schemas']`
(Content, Structured, BlockEntry, NewsList, NewsItem, …); `graphql.d.ts` has a type per GraphQL
type (Query, Page, PageContent, ContentItem, BlockEntry, NewsList, …), enums as string unions.

## Regenerate

From the repository root, after a change to `openapi.js` or `graphql-sdl.js`:

```sh
npm run types        # npm ci in examples/types, then writes the four files
npm run types:check  # writes nothing; fails when a file is out of date
```

## Drift check

- `npm test` (workflow Build): `test/api-types.test.mjs` compares the SHA-256 of the current
  sources with the hash each generated file names in its second line, without the generators.
- Workflow "API types (drift check)" (`.github/workflows/api-types.yaml`), on every push and pull
  request that changes the sources, this folder or the example's data layer: `npm ci`,
  `npm run check` (the regenerated files must equal the committed ones byte for byte),
  `tsc --strict` over both files, and `tsc --checkJs` over the example's `lib/map.mjs`.
