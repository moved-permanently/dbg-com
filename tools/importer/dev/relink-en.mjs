/* eslint-disable no-console */
/*
 * Order 20: in the given English showcase documents (local content/<path>.plain.html, the same
 * HTML as in DA), www /dbg-en links to pages with a row in the DA sheet /language-map (column en)
 * become showcase paths. Prints the number of changed links per document.
 * Usage: node tools/importer/dev/relink-en.mjs <language-map.json> /dbg-en/path ...
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { retargetLinks } from '../lib/relink.js';

const [mapFile, ...paths] = process.argv.slice(2);
const map = JSON.parse(readFileSync(mapFile, 'utf8'));
const en = (map.data || []).map((r) => r.en).filter(Boolean);
paths.forEach((p) => {
  const file = `content${p}.plain.html`;
  const { html, changed } = retargetLinks(readFileSync(file, 'utf8'), en);
  if (changed) writeFileSync(file, html);
  console.log(`${changed}\t${p}`);
});
