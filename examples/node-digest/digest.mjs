#!/usr/bin/env node
/**
 * A digest of the Deutsche Börse Group showcase from its public API (order 136): plain Node.js 24,
 * no dependencies. Three requests, one after the other: the latest group press releases, one IR
 * list with its total and one instrument search. Writes out/digest.csv and out/digest.html and
 * keeps the answers' ETags in .digest-cache.json, so the next run asks with If-None-Match and
 * gets 304 for what did not change. See README.md.
 *
 *   node digest.mjs [--lang en|de] [--ir dbg-voting-rights|dbg-ad-hoc|dbg-regulatory]
 *                   [--q SAP] [--limit 5] [--out out] [--cache .digest-cache.json | --no-cache]
 */
import {
  readFileSync, writeFileSync, mkdirSync, renameSync,
} from 'node:fs';
import { join } from 'node:path';
import { createClient } from './lib/client.mjs';
import {
  pressSection, irSection, instrumentSection, buildDigest, toCsv, toHtml, parseArgs,
} from './lib/digest.mjs';

const USAGE = `Usage: node digest.mjs [options]

  --lang en|de        the language of the press releases, the IR list and the links (en)
  --ir <list>         dbg-voting-rights (default), dbg-ad-hoc or dbg-regulatory
  --q <query>         the instrument search (SAP)
  --limit <1-20>      entries per list (5)
  --out <dir>         where digest.csv and digest.html go (out)
  --cache <file>      the ETag cache (.digest-cache.json); --no-cache for none
  --base <url>        the API host (https://deutsche-boerse.goeslive.today)
`;

let opts;
try {
  opts = parseArgs(process.argv.slice(2));
} catch (e) {
  console.error(`digest: ${e.message}\n\n${USAGE}`);
  process.exit(2);
}
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}

let cache = {};
if (opts.cache) {
  try {
    cache = JSON.parse(readFileSync(opts.cache, 'utf8'));
  } catch { /* the first run, or an unreadable cache: start empty */ }
}
const client = createClient({ base: opts.base, cache });
const { lang, limit } = opts;
const print = () => client.log.forEach((l) => console.log(`${l.status}  GET ${l.path}${l.fromCache ? ' (unchanged, from the cache)' : ''}${l.attempts > 1 ? ' (second try)' : ''}`));

let press;
let ir;
let instruments;
try {
  press = await client.get(`/api/news?source=dbg-press&lang=${lang}&limit=${limit}`);
  ir = await client.get(`/api/news?source=${opts.ir}&lang=${lang}&limit=${limit}`);
  instruments = await client.get(`/api/instruments/search?q=${encodeURIComponent(opts.q)}&limit=${limit}`);
} catch (e) {
  print();
  console.error(`digest: ${e.message}. Nothing was written.`);
  process.exit(1);
}

const digest = buildDigest({
  generatedAt: new Date(),
  lang,
  base: opts.base,
  sections: [
    pressSection(press.body, lang),
    irSection(ir.body, opts.ir, lang),
    instrumentSection(instruments.body, opts.q, lang, opts.base),
  ],
  requests: client.log,
});
mkdirSync(opts.out, { recursive: true });
// written next to the target, then renamed: a reader never sees half a file
const write = (name, text) => {
  const target = join(opts.out, name);
  writeFileSync(`${target}.tmp`, text);
  renameSync(`${target}.tmp`, target);
  return target;
};
const csv = write('digest.csv', toCsv(digest));
const html = write('digest.html', toHtml(digest));
if (opts.cache) writeFileSync(opts.cache, `${JSON.stringify(client.cache)}\n`);

print();
const unchanged = client.log.filter((l) => l.fromCache).length;
console.log(`${client.log.length} requests: ${client.log.length - unchanged} fetched, ${unchanged} unchanged (304)${client.requests() > client.log.length ? `, ${client.requests()} sent with retries` : ''}`);
const rows = digest.sections.map((s) => `${s.title} ${s.rows.length}${s.total !== null ? ` of ${s.estimated ? 'about ' : ''}${s.total}` : ''}`).join(', ');
console.log(`${rows}\nWrote ${csv} and ${html}`);
