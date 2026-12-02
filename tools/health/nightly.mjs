#!/usr/bin/env node
/**
 * The nightly content health check (order 102): every page of both sites' query indexes on
 * aem.live, one request at a time and at least 250 ms apart (page routes, then the distinct
 * internal links of the main areas). Per page: 200, exactly one h1, no about:error, no images or
 * media from www, the language against the folder; every internal link resolves. The summary
 * counts the pages per language folder (/dbg-de, /dbg-en, /ex-de, /ex-en; since order 151), and
 * a whole run (no --limit) with an empty folder is broken. Writes the job
 * summary ($GITHUB_STEP_SUMMARY, else stdout) and the full report (--report, default
 * health-report.json); exits 1 only when something is broken.
 *
 *   node tools/health/nightly.mjs [--limit 20] [--report health-report.json] [--spacing 250]
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import {
  SITES, SPACING_MS, linkTarget, mainLinks, pageProblems, summarize,
} from './checks.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const LIMIT = Number(arg('limit', 0)) || Infinity;
const REPORT = arg('report', 'health-report.json');
const SPACING = Math.max(SPACING_MS, Number(arg('spacing', SPACING_MS)));
const HEADERS = { 'user-agent': 'dbg-showcase-health/1 (nightly content check; github.com/moved-permanently/dbg-com)' };

let last = 0;
let requests = 0;
/** one request at a time, at least SPACING ms after the previous one started */
async function polite(url, init = {}) {
  const wait = last + SPACING - Date.now();
  if (wait > 0) await new Promise((r) => { setTimeout(r, wait); });
  last = Date.now();
  requests += 1;
  return fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), ...init, headers: { ...HEADERS, ...init.headers } });
}

const started = Date.now();
const pages = [];
for (const [brand, site] of Object.entries(SITES)) {
  // eslint-disable-next-line no-await-in-loop
  const index = await (await polite(`${site.live}/query-index.json?limit=5000`)).json();
  (index.data || []).forEach((row) => pages.push({ brand, path: row.path, url: `${site.live}${row.path}` }));
}
const todo = pages.slice(0, LIMIT);
const links = new Map(); // url -> { url, from: [paths] }
const seen = new Map(); // fetched page url -> status
for (const page of todo) {
  let res;
  let html = '';
  try {
    // eslint-disable-next-line no-await-in-loop
    res = await polite(page.url);
    // eslint-disable-next-line no-await-in-loop
    html = await res.text();
  } catch (e) {
    page.problems = [{ check: 'status', detail: e.name === 'TimeoutError' ? 'no answer in 20 s' : e.message }];
    continue; // eslint-disable-line no-continue
  }
  const finalUrl = res.url || page.url;
  if (new URL(finalUrl).pathname !== new URL(page.url).pathname) page.redirectedTo = finalUrl;
  seen.set(page.url, res.status);
  page.problems = pageProblems({
    status: res.status, html, path: page.path, url: page.url, finalUrl,
  });
  if (res.status === 200) {
    mainLinks(html).forEach((href) => {
      const target = linkTarget(href, finalUrl);
      if (!target) return;
      if (!links.has(target)) links.set(target, { url: target, from: [] });
      const entry = links.get(target);
      if (!entry.from.includes(page.path)) entry.from.push(page.path);
    });
  }
  if (page.problems.length) console.log(`${page.path}: ${page.problems.map((p) => `${p.check} ${p.detail}`).join('; ')}`);
}

for (const link of links.values()) {
  if (seen.has(link.url)) {
    link.status = seen.get(link.url);
    continue; // eslint-disable-line no-continue
  }
  try {
    // eslint-disable-next-line no-await-in-loop
    let res = await polite(link.url, { method: 'HEAD' });
    // eslint-disable-next-line no-await-in-loop
    if (res.status === 405 || res.status === 501) res = await polite(link.url);
    link.status = res.status;
  } catch (e) {
    link.error = e.name === 'TimeoutError' ? 'no answer in 20 s' : e.message;
  }
  if (link.error || link.status >= 400) console.log(`broken link ${link.url} (${link.error || link.status}) from ${link.from.join(', ')}`);
}

const report = {
  at: new Date(started).toISOString(),
  minutes: Math.round((Date.now() - started) / 600) / 100,
  requests,
  spacingMs: SPACING,
  pages: todo,
  links: [...links.values()],
};
// a whole run must reach every language folder, German Eurex included (order 151)
const summary = summarize(report, { requireFolders: LIMIT === Infinity });
writeFileSync(REPORT, JSON.stringify({
  ...report, counts: summary.counts, folders: summary.folders, broken: summary.broken,
}, null, 2));
const text = `## Content health (aem.live, both sites)\n\n${report.pages.length} pages and ${report.links.length} distinct internal links in ${report.minutes} min, ${requests} requests at least ${SPACING} ms apart.\n\n${summary.markdown}\n\n${summary.broken ? '**Something is broken: see the tables above and the report artifact.**' : 'Nothing is broken.'}\n`;
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
console.log(text);
process.exit(summary.broken ? 1 : 0);
