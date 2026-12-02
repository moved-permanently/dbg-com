#!/usr/bin/env node
/**
 * Restore an export into Document Authoring (orders 103, 129).
 *
 *   node tools/export/restore.mjs <folder> [<org>/<site>] --dry-run [--prefix /drafts/…]
 *   node tools/export/restore.mjs <folder> [<org>/<site>] --prefix /drafts/<name> [--concurrency 3]
 *
 * --dry-run prints, for every file of manifest.json, the upload it would make and the files that
 * no longer match the manifest; nothing is uploaded. A real run needs --prefix, a folder under
 * /drafts/: every file is written to <prefix><path> (nothing outside the prefix), media, then
 * sheets, then documents, read back and checked against the manifest's sha256; run it again to
 * resume. DA only: nothing is previewed or published. A restore over the original paths is not
 * offered (see docs/export.md). The token comes from DA_TOKEN (or IMS_TOKEN), never printed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { restorePlan, restorePrefix, restoreSite } from './da.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? null : args[i + 1];
};
const [folder, target] = args.filter((a, i) => !a.startsWith('--') && !['--prefix', '--concurrency'].includes(args[i - 1]));
// the prefix first: a real run never starts without one
let prefix = opt('prefix');
if (prefix !== null || !args.includes('--dry-run')) {
  try {
    prefix = restorePrefix(prefix);
  } catch (e) {
    console.error(`restore.mjs: a real restore needs --prefix, a folder under /drafts/ (${e.message}); see docs/export.md`);
    process.exit(2);
  }
}
const manifest = JSON.parse(readFileSync(join(folder || '.', 'manifest.json'), 'utf8'));
const [org, site] = target ? target.split('/') : [manifest.org, manifest.site];

if (args.includes('--dry-run')) {
  const plan = restorePlan(manifest, {
    org, site, prefix, read: (p) => readFileSync(join(folder, p)),
  });
  plan.uploads.forEach((u) => console.log(`${u.method} ${u.url} (${u.size} bytes, ${u.type})`));
  const bytes = plan.uploads.reduce((s, u) => s + u.size, 0);
  console.log(`\nDry run: ${plan.uploads.length} uploads into ${org}/${site}${prefix || ''}, ${(bytes / 1024 / 1024).toFixed(1)} MB; ${plan.mismatches.length ? `${plan.mismatches.length} files no longer match the manifest: ${plan.mismatches.slice(0, 10).join(', ')}` : 'every file matches the manifest'}. Nothing was uploaded.`);
  process.exit(0);
}

const token = process.env.DA_TOKEN || process.env.IMS_TOKEN || null;
console.log(`Restoring ${folder} into ${org}/${site}${prefix} (DA only, ${token ? 'with the token from the environment' : 'no token in the environment'})`);
try {
  const r = await restoreSite({
    folder, org, site, prefix, token, concurrency: Number(opt('concurrency')) || 3,
  });
  console.log(`Done in ${r.seconds} s, ${r.requests} requests: ${r.files} files (${r.counts.document} documents, ${r.counts.sheet} sheets, ${r.counts.media} media); written and verified ${r.verified}, already there ${r.skipped}, failed ${r.failed.length}.`);
  r.failed.slice(0, 20).forEach((f) => console.log(`  failed: ${f.path} (${f.reason})`));
  process.exit(r.failed.length ? 1 : 0);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
