#!/usr/bin/env node
/**
 * Export a Document Authoring site, read only (order 103):
 *
 *   DA_TOKEN=<your IMS token> node tools/export/export.mjs <org>/<site> <folder> [--concurrency 3]
 *
 * Writes every document (.html as DA stores it), sheet (.json) and media file under its DA path
 * into <folder>, plus manifest.json (path, type, size, lastModified, sha256). Run it again to
 * resume or refresh: unchanged files are not fetched again. The token is read from DA_TOKEN (or
 * IMS_TOKEN) and never printed; without one the requests go out unauthenticated (where a proxy
 * adds the credentials). Exit code 1 when a file could not be read. See docs/export.md.
 */
import { resolve } from 'node:path';
import { exportSite } from './da.mjs';

const [target, folder] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--concurrency');
const m = /^([\w-]+)\/([\w-]+)$/.exec(target || '');
if (!m || !folder) {
  console.error('usage: DA_TOKEN=… node tools/export/export.mjs <org>/<site> <folder>');
  process.exit(2);
}
const i = process.argv.indexOf('--concurrency');
const token = process.env.DA_TOKEN || process.env.IMS_TOKEN || null;
console.log(`Exporting ${target} into ${resolve(folder)} (${token ? 'with the token from the environment' : 'no token in the environment'})`);
try {
  const r = await exportSite({
    org: m[1], site: m[2], out: folder, token, concurrency: i > 0 ? Number(process.argv[i + 1]) : 3,
  });
  const mb = (r.bytes / 1024 / 1024).toFixed(1);
  console.log(`Done in ${r.seconds} s: ${r.files} files (${r.counts.document} documents, ${r.counts.sheet} sheets, ${r.counts.media} media) in ${r.folders} folders, ${mb} MB; fetched ${r.fetched}, unchanged ${r.skipped}${r.errors.length ? `, ${r.errors.length} errors (see manifest.json)` : ''}.`);
  process.exit(r.errors.length ? 1 : 0);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
