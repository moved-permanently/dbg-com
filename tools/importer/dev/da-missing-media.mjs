/*
 * The DA media check before an upload line (order 168): every picture and file the given documents
 * reference (lib/media-refs.js) is looked up in DA (admin.da.live source, HEAD, one at a time); the
 * ones DA does not have are listed with the documents that use them, and whether the workspace has
 * the file to upload. Exit code 1 when one is missing. Reads only.
 * Run from the repo root: node tools/importer/dev/da-missing-media.mjs <path>... | --all
 *   (path as /dbg-de/...; --all: every document under content/ except the block library)
 */
/* eslint-disable no-console */
import {
  readFileSync, existsSync, readdirSync, statSync,
} from 'node:fs';
import { join } from 'node:path';
import { mediaRefs } from '../lib/media-refs.js';

const DA = 'https://admin.da.live/source/moved-permanently/dbg-com';
const args = process.argv.slice(2);
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  if (statSync(p).isDirectory()) return /^(media-da|library)$/.test(n) ? [] : walk(p);
  return p.endsWith('.plain.html') ? [p.slice('content'.length, -'.plain.html'.length)] : [];
});
const paths = args.includes('--all') ? walk('content') : args.filter((a) => a.startsWith('/'));
const users = new Map();
paths.forEach((p) => mediaRefs(readFileSync(`content${p}.plain.html`, 'utf8')).forEach((m) => {
  if (!users.has(m)) users.set(m, []);
  users.get(m).push(p);
}));
const missing = [];
// one request at a time
await [...users.keys()].sort().reduce((done, m) => done.then(async () => {
  const res = await fetch(`${DA}${m}`, { method: 'HEAD' });
  if (res.status !== 200) missing.push([m, res.status]);
}), Promise.resolve());
console.log(`${paths.length} documents, ${users.size} pictures and files referenced, ${missing.length} not in DA`);
missing.forEach(([m, status]) => {
  const local = existsSync(`content/media-da${m}`) ? 'in the workspace' : 'NOT in the workspace';
  console.log(`  ${status} ${m} (${local}) used by ${users.get(m).join(', ')}`);
});
process.exitCode = missing.length ? 1 : 0;
