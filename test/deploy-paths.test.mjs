/* order 153: the Worker deploys when a file it bundles changes, also one outside its folder (the site search core, the language switch, the shared lib); /api/version is then never older than the code the Worker runs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  relativeImports, bundledFiles, pushPaths, covered,
} from '../tools/ci/deploy-paths.mjs';

test('relativeImports: static and dynamic relative imports; packages and URLs are not', () => {
  const src = `import a from './a.js';
import { b } from "../../b.mjs";
export { c } from './c.js';
const d = await import('./d.js');
import x from 'node:fs';
import y from 'graphql';
// import z from './commented.js' is still listed: a false positive only widens the paths`;
  assert.deepEqual(relativeImports(src), ['./a.js', '../../b.mjs', './c.js', './d.js', './commented.js']);
});

test('bundledFiles: every file reached from the entry, by repository path, following imports outside the folder too', () => {
  const files = {
    'w/src/index.js': "import './api/x.js'; import '../../../blocks/s/search.js';",
    'w/src/api/x.js': "import { m } from '../../../lib/map.mjs';",
    'blocks/s/search.js': '',
    'lib/map.mjs': "import './api.mjs';",
    'lib/api.mjs': '',
  };
  const read = (p) => (p in files ? files[p] : null);
  assert.deepEqual(bundledFiles('w/src/index.js', read).sort(), ['blocks/s/search.js', 'lib/api.mjs', 'lib/map.mjs', 'w/src/api/x.js', 'w/src/index.js']);
});

test('pushPaths and covered: the push paths of a workflow, matched with * and **', () => {
  const yaml = `name: Deploy
on:
  push:
    branches: [main]
    paths:
      - 'tools/workers/dbg-edge/**'
      - "blocks/site-search/search.js"
      - test/dbg-edge*.test.mjs
  workflow_dispatch:
`;
  const paths = pushPaths(yaml);
  assert.deepEqual(paths, ['tools/workers/dbg-edge/**', 'blocks/site-search/search.js', 'test/dbg-edge*.test.mjs']);
  assert.equal(covered('tools/workers/dbg-edge/src/a/b.js', paths), true);
  assert.equal(covered('blocks/site-search/search.js', paths), true);
  assert.equal(covered('blocks/site-search/site-search.js', paths), false);
  assert.equal(covered('test/dbg-edge-status.test.mjs', paths), true);
  assert.equal(covered('test/sub/dbg-edge-x.test.mjs', paths), false, '* stays within a folder');
});

test('Deploy dbg-edge: its push paths cover every file the Worker bundles', () => {
  const read = (p) => {
    try {
      return readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    } catch {
      return null;
    }
  };
  const files = bundledFiles('tools/workers/dbg-edge/src/index.js', read);
  const outside = files.filter((f) => !f.startsWith('tools/workers/dbg-edge/'));
  assert.ok(outside.includes('blocks/site-search/search.js'), 'the site search core is bundled');
  const paths = pushPaths(read('.github/workflows/deploy-dbg-edge.yaml'));
  const missing = files.filter((f) => !covered(f, paths));
  assert.deepEqual(missing, [], 'a change to these would not redeploy the Worker');
});
