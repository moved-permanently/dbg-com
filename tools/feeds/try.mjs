#!/usr/bin/env node
/**
 * Dry run of a new feed (order 100): reads a sample (file or URL), maps it with a declarative
 * mapping (tools/feeds/mappings/*.json, see adapter.mjs) and prints the first records, a
 * validation report and what the import would change. Writes nothing, anywhere.
 *
 *   node tools/feeds/try.mjs <mapping.json> <file-or-url> [--first 3] [--offline] [--emit]
 *
 * Without --offline it reads (GET only, spaced) the public product search for each ISIN and the
 * published page for each news path, to say new / update / unchanged. --emit prints the whole
 * body the import would get (the instrument CSV, or the news items as JSON). Exit code 1 when the
 * report has issues or the import would refuse the file, else 0.
 */
import { readFileSync } from 'node:fs';
import { dryRun } from './adapter.mjs';

const HOST = 'https://deutsche-boerse.goeslive.today';
const LIVE = 'https://main--dbg-com--moved-permanently.aem.live';
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const [mappingFile, source] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--first');
if (!mappingFile || !source) {
  console.error('usage: node tools/feeds/try.mjs <mapping.json> <file-or-url> [--first 3] [--offline] [--emit]');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function read(src) {
  if (!/^https?:\/\//.test(src)) return readFileSync(src, 'utf8');
  const res = await fetch(src, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${src} answered ${res.status}`);
  return res.text();
}

/** read-only lookups, spaced, at most 100 */
let lookups = 0;
async function lookup(kind, key) {
  lookups += 1;
  if (lookups > 100) return null;
  await sleep(150);
  if (kind === 'instrument') {
    const res = await fetch(`${HOST}/api/instruments/search?q=${encodeURIComponent(key)}&limit=1`, { signal: AbortSignal.timeout(10000) });
    const body = await res.json().catch(() => ({}));
    const hit = (body.items || [])[0];
    return hit && hit.isin === key ? hit : null;
  }
  const res = await fetch(`${LIVE}${key}`, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
  return res.status === 200;
}

const mapping = JSON.parse(readFileSync(mappingFile, 'utf8'));
const out = await dryRun(mapping, await read(source), {
  lookup: flag('offline') ? null : lookup, first: Number(option('first', 3)),
});
const { report, preview } = out;
const lines = [];
lines.push(`Feed: ${out.name} (${out.format} -> ${out.target}), source: ${source}`);
lines.push(`Records: ${report.records} records, ${report.valid} valid, ${report.records - report.valid} with issues`);
lines.push('', `First ${out.first.length} records (our ${out.target === 'news' ? 'news items, EQS import shape' : 'instrument rows'}):`);
lines.push(...JSON.stringify(out.first, null, 2).split('\n').map((l) => `  ${l}`));
lines.push('', 'Validation report:');
if (!report.issues.length) lines.push('  no issues');
report.issues.forEach((i) => lines.push(`  - record ${i.record}, ${i.field}: ${i.kind} (${i.message})`));
if (report.issues.length) lines.push(`  by kind: ${Object.entries(report.byKind).map(([k, n]) => `${k} ${n}`).join(', ')}`);
lines.push('', 'Import preview:');
if (out.target === 'instruments') {
  lines.push(`  POST /api/import/instruments: ${preview.files} file(s), ${preview.rows} rows; the import's parser ${preview.accepted ? 'accepts it' : `refuses it: ${preview.error}`}`);
  lines.push(...(flag('emit') ? preview.body : preview.body.split('\n').slice(0, 4).join('\n')).split('\n').map((l) => `    ${l}`));
} else {
  lines.push(`  POST /api/import/eqs: ${preview.pages.length} page(s)${preview.accepted ? '' : `; refused: ${preview.error}`}`);
  preview.pages.forEach((p) => lines.push(`    ${p.path}`));
  if (flag('emit')) lines.push(JSON.stringify(out.first, null, 2));
}
lines.push('', 'What the import would change:');
if (!out.changes) lines.push('  not looked up (--offline)');
else {
  const counts = out.changes.reduce((acc, c) => ({ ...acc, [c.change]: (acc[c.change] || 0) + 1 }), {});
  lines.push(`  ${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(', ') || 'nothing'}`);
  out.changes.forEach((c) => lines.push(`  - ${c.key}: ${c.change}${c.fields?.length ? ` (${c.fields.map((f) => `${f.field} ${f.from} -> ${f.to}`).join(', ')})` : ''}`));
}
lines.push('', 'Nothing was written (dry run).');
console.log(lines.join('\n'));
process.exit(report.issues.length || !preview.accepted ? 1 : 0);
