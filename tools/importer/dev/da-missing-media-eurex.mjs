/*
 * The DA media check before a Eurex upload line (order 183), the twin of da-missing-media.mjs
 * (which reads the group's /media-da/ paths and DA dbg-com): every picture and file the given
 * Eurex documents reference (lib/eurex-media-refs.js) is looked up in DA dbg-eurex (admin.da.live
 * source, HEAD, one at a time); the ones DA does not have are listed with the documents that use
 * them. Exit code 1 when one is missing. Reads only.
 * Run from the repo root:
 *   node tools/importer/dev/da-missing-media-eurex.mjs <contentDir> <path>... | --all
 *   (contentDir: the Eurex workspace's content folder; path as /ex-de/...; --all: every document
 *   under it except drafts)
 */
/* eslint-disable no-console */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { eurexMediaRefs } from '../lib/eurex-media-refs.js';

const DA = 'https://admin.da.live/source/moved-permanently/dbg-eurex';
const [dir, ...args] = process.argv.slice(2);
if (!dir) {
  console.error('usage: da-missing-media-eurex.mjs <contentDir> <path>... | --all');
  process.exit(2);
}
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  if (statSync(p).isDirectory()) return n === 'drafts' ? [] : walk(p);
  return p.endsWith('.plain.html') ? [p.slice(dir.length, -'.plain.html'.length)] : [];
});
const paths = args.includes('--all') ? walk(dir) : args.filter((a) => a.startsWith('/'));
const users = new Map();
paths.forEach((p) => eurexMediaRefs(readFileSync(`${dir}${p}.plain.html`, 'utf8')).forEach((m) => {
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
missing.forEach(([m, status]) => console.log(`  ${status} ${m} used by ${users.get(m).join(', ')}`));
process.exitCode = missing.length ? 1 : 0;
