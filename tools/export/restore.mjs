#!/usr/bin/env node
/**
 * What a restore of an export would do (order 103): dry run only, nothing is uploaded.
 *
 *   node tools/export/restore.mjs <folder> [<org>/<site>] --dry-run
 *
 * Prints, for every file of manifest.json, the upload it would make (POST to the DA source API,
 * by default into the org/site it came from) and the files that no longer match the manifest.
 * Without --dry-run it refuses: this version has no restore writes. See docs/export.md.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { restorePlan } from './da.mjs';

if (!process.argv.includes('--dry-run')) {
  console.error('restore.mjs: only --dry-run is available in this version (no restore writes); see docs/export.md');
  process.exit(2);
}
const [folder, target] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'));
const [org, site] = target ? target.split('/') : [manifest.org, manifest.site];
const plan = restorePlan(manifest, { org, site, read: (p) => readFileSync(join(folder, p)) });
plan.uploads.forEach((u) => console.log(`${u.method} ${u.url} (${u.size} bytes, ${u.type})`));
const bytes = plan.uploads.reduce((s, u) => s + u.size, 0);
console.log(`\nDry run: ${plan.uploads.length} uploads into ${org}/${site}, ${(bytes / 1024 / 1024).toFixed(1)} MB; ${plan.mismatches.length ? `${plan.mismatches.length} files no longer match the manifest: ${plan.mismatches.slice(0, 10).join(', ')}` : 'every file matches the manifest'}. Nothing was uploaded.`);
