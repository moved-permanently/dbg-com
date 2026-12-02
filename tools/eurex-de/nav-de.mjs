#!/usr/bin/env node
/**
 * Writes tools/eurex-de/nav-de.json (order 142): www.eurex.com's German main navigation in its
 * order and nesting, each link with our /ex-de path (nav-core.mjs, pairs.json of order 141).
 * Reads the header of www.eurex.com/ex-de/ that order 141 fetched (2 Dec 2026, kept as
 * test/fixtures/eurex-de/www-ex-de-home-nav.html); --fetch reads it again (a Mozilla user agent,
 * one request; stops on 403 or 429). Nothing is uploaded, no /language-map row written.
 *   node tools/eurex-de/nav-de.mjs [--fetch]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { germanNavTree, mapNav, navCounts } from './nav-core.mjs';
import { WWW, stopStatus } from './pairs-core.mjs';

const root = new URL('../../', import.meta.url);
const SAVED = 'test/fixtures/eurex-de/www-ex-de-home-nav.html';
let html;
let source = `${WWW}/ex-de/ as fetched by order 141 on 2 Dec 2026 (${SAVED})`;
if (process.argv.includes('--fetch')) {
  const res = await fetch(`${WWW}/ex-de/`, { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' } });
  if (stopStatus(res.status)) {
    console.error(`www.eurex.com answered ${res.status}: stopped, nothing written.`);
    process.exit(3);
  }
  html = await res.text();
  source = `${WWW}/ex-de/, fetched ${new Date().toISOString()}`;
} else {
  html = readFileSync(new URL(SAVED, root), 'utf8');
}
const pairs = JSON.parse(readFileSync(new URL('tools/eurex-de/pairs.json', root), 'utf8'));
const nav = mapNav(germanNavTree(html), pairs.pages);
const out = {
  source,
  rule: 'exDe: the twin\'s path from pairs.json, else the Eurex importer\'s path rule (pairs-core.mjs eurexSitePath); englishTwin false: a German page with no English twin with us',
  counts: navCounts(nav),
  nav,
};
writeFileSync(new URL('tools/eurex-de/nav-de.json', root), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out.counts));
