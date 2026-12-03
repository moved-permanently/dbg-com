/* eslint-disable no-console */
/*
 * The showcase's two vendor list files in DBG's format (order 162) on disk, as
 * GET /api/import/sample/vendor-products and vendor-pairs hand them out: built from the public
 * vendor list by tools/workers/dbg-edge/src/import/showcase-files.js (invented numbers).
 * Usage: node tools/mds/build-files.mjs <out dir> [HHMMSS]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { showcaseVendorFiles } from '../workers/dbg-edge/src/import/showcase-files.js';
import { publicVendors } from '../workers/dbg-edge/src/import/mds-public.js';

const [dir, time = new Date().toISOString().slice(11, 19).replace(/:/g, '')] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const { products, pairs } = showcaseVendorFiles(publicVendors(), time);
[products, pairs].forEach((f) => {
  writeFileSync(`${dir}/${f.name}`, f.bytes);
  console.log(`${dir}/${f.name}: ${f.bytes.length} bytes`);
});
