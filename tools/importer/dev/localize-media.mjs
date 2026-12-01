/*
 * After run-bulk-import: gives the images of the imported English pages their DA copies, as the
 * German pages have them (/media-da/media/<folder>/<id>-<name> locally, content.da.live in DA).
 * A www image whose blob id is already in DA (data/dbg-media.js) keeps that file; a new one is
 * downloaded once to content/media-da/media/<folder>/ (folder by page: landing, article, static).
 * Rewrites src/srcset in content/<en path>.plain.html and prints the new files (to upload to DA).
 * Run from the repo root: node tools/importer/dev/localize-media.mjs
 */
import {
  readFileSync, writeFileSync, existsSync, mkdirSync,
} from 'node:fs';
import { dirname } from 'node:path';
import PAGES from '../data/dbg-pages.js';
import KNOWN from '../data/dbg-media.js';
import {
  mediaPath, mediaFolder, blobId, WWW,
} from '../lib/paths.js';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const fresh = [];
const seen = { ...KNOWN }; // ids placed during this run are reused by later pages
const failed = [];

async function download(url, file) {
  const resp = await fetch(url, { headers: { 'user-agent': UA } });
  if (!resp.ok) throw new Error(`${resp.status} ${url}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await resp.arrayBuffer()));
}

// the English pages (and the German pages imported with them), then the chrome documents (nav, footer, sidebar contacts: folder chrome, where
// the German files carry no blob id, so a file of the same name there is reused)
const DOCS = [
  ...PAGES.pages.filter((p) => p.en).map((p) => ({ path: p.en, folder: mediaFolder(p.en) })),
  // new pages (order 53) are imported in both languages: their German page too
  ...PAGES.pages.filter((p) => p.meta === 'auto' && p.de).map((p) => ({ path: p.de, folder: mediaFolder(p.de) })),
  ...['/dbg-en/nav', '/dbg-en/footer', '/fragments/sidebar-contact-ir-en', '/fragments/sidebar-contact-media-en']
    .map((path) => ({ path, folder: 'chrome' })),
];
const baseName = (url) => decodeURIComponent(String(url).split(/[?#]/)[0].split('/').pop()).toLowerCase();

for (const page of DOCS) {
  const file = `content${page.path}.plain.html`;
  if (!existsSync(file)) continue;
  let html = readFileSync(file, 'utf8');
  const urls = [...new Set([...html.matchAll(/(?:src|srcset)="([^"]+)"/g)].map((m) => m[1]))];
  for (const url of urls) {
    let local = mediaPath(url, seen, page.folder);
    if (!local) continue;
    if (page.folder === 'chrome' && !seen[blobId(url)] && existsSync(`content/media-da/media/chrome/${baseName(url)}`)) {
      local = `/media-da/media/chrome/${baseName(url)}`;
    }
    const target = `content${local}`;
    if (!existsSync(target)) {
      try {
        await download(new URL(url.replace(/&amp;/g, '&'), WWW).href, target);
        fresh.push(local);
      } catch (e) {
        failed.push(`${page.path}: ${e.message}`);
        continue;
      }
    }
    seen[blobId(url)] = local;
    html = html.split(`"${url}"`).join(`"${local}"`);
  }
  writeFileSync(file, html);
}
console.log(`new media files: ${fresh.length}`);
fresh.forEach((f) => console.log(`  ${f}`));
if (failed.length) {
  console.log(`failed: ${failed.length}`);
  failed.forEach((f) => console.log(`  ${f}`));
}
