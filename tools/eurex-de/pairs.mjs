#!/usr/bin/env node
/**
 * Builds tools/eurex-de/pairs.json (order 141): for every live /ex-en page of dbg-eurex (its query
 * index), the www.eurex.com English page it was imported from (tools/importer/urls-eurex.txt, by
 * the importer's path rule), the German version www names for it (hreflang="de", else the
 * language switch; never a translated path) and the /ex-de path it gets with us; then the German
 * pages of www's German main navigation that are no English page's twin with us.
 *
 * Polite: a Mozilla user agent, one request at a time, at least 2 s apart (--gap); the run stops
 * on the first 403 or 429 and writes nothing. Nothing is uploaded and no /language-map row is
 * written: the map stays empty until German pages are live (hreflang and the switch read it).
 *   node tools/eurex-de/pairs.mjs [--gap 2000]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  WWW, eurexSitePath, germanVersion, mainNavLinks, germanOnlyNav, pairEntry, stopStatus,
} from './pairs-core.mjs';

const args = process.argv.slice(2);
const gap = Math.max(2000, Number(args[args.indexOf('--gap') + 1]) || 2000);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const INDEX = 'https://main--dbg-eurex--moved-permanently.aem.live/query-index.json?limit=1000';
const root = new URL('../../', import.meta.url);
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

let last = 0;
async function www(url) {
  const wait = last + gap - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (stopStatus(res.status)) {
    console.error(`www.eurex.com answered ${res.status} for ${url}: stopped, nothing written.`);
    process.exit(3);
  }
  return { status: res.status, html: res.ok ? await res.text() : '', finalUrl: res.url };
}

const urls = readFileSync(new URL('tools/importer/urls-eurex.txt', root), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const byPath = new Map(urls.map((u) => [eurexSitePath(u), u]));
const live = (await (await fetch(INDEX)).json()).data.map((r) => r.path).filter((p) => /^\/ex-en(\/|$)/.test(p)).sort();
console.log(`${live.length} live /ex-en pages, ${urls.length} www sources`);

const pages = [];
const problems = [];
for (const exEn of live) {
  const wwwEn = byPath.get(exEn) || null;
  if (!wwwEn) {
    pages.push(pairEntry(exEn, null, null));
    console.log(`  ${exEn}: no www source (our own page)`);
    continue; // eslint-disable-line no-continue
  }
  const { status, html } = await www(wwwEn); // eslint-disable-line no-await-in-loop
  if (status !== 200) problems.push(`${wwwEn}: HTTP ${status}`);
  const german = status === 200 ? germanVersion(html, wwwEn) : null;
  pages.push(pairEntry(exEn, wwwEn, german));
  console.log(`  ${exEn} -> ${german ? `${german.url} (${german.via})` : `no German version${status !== 200 ? ` (HTTP ${status})` : ''}`}`);
}

const home = await www(`${WWW}/ex-de/`);
const nav = home.status === 200 ? mainNavLinks(home.html) : [];
if (home.status !== 200) problems.push(`${WWW}/ex-de/: HTTP ${home.status}`);
const germanOnly = germanOnlyNav(nav, pages);
const all = pages.flatMap((p) => [p.wwwEn, p.wwwDe]).concat(germanOnly.map((g) => g.wwwDe));
const out = {
  made: new Date().toISOString(),
  source: 'www.eurex.com: hreflang="de" or the language switch of each English page; the German main navigation of www.eurex.com/ex-de/',
  rule: 'exDe and exEn by the Eurex importer\'s path rule (tools/eurex-de/pairs-core.mjs eurexSitePath)',
  counts: {
    pages: pages.length,
    withGerman: pages.filter((p) => p.wwwDe).length,
    withoutGerman: pages.filter((p) => p.wwwEn && !p.wwwDe).length,
    noWwwSource: pages.filter((p) => !p.wwwEn).length,
    navGerman: nav.length,
    germanOnlyNav: germanOnly.length,
  },
  problems,
  nonAscii: all.filter((u) => u && /%[0-9a-f]{2}|[^\x00-\x7f]/i.test(u)), // eslint-disable-line no-control-regex
  pages,
  germanOnlyNav: germanOnly,
};
writeFileSync(new URL('tools/eurex-de/pairs.json', root), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out.counts), problems.length ? `problems: ${problems.join('; ')}` : '');
