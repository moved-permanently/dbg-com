#!/usr/bin/env node
/**
 * Lighthouse in CI (order 99): runs the pinned Lighthouse CLI 3 times per page (mobile, one page
 * after the other), takes the median per category, writes a table to the GitHub job summary
 * ($GITHUB_STEP_SUMMARY, else stdout) and exits 1 only when a page is under a threshold or did not
 * finish. Pages, thresholds and the one named exception: scores.mjs.
 *
 *   node tools/lighthouse/ci.mjs [--runs 3] [--only "Investor Relations"]
 *
 * Needs Chrome (CHROME_PATH, else what chrome-launcher finds) and network access to aem.live.
 */
import { execFile } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  LIGHTHOUSE_VERSION, PAGES, medianScores, scoresOf, summaryTable, verdict,
} from './scores.mjs';

const run = promisify(execFile);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const RUNS = Number(arg('runs', 3));
const ONLY = arg('only', null);
const dir = mkdtempSync(join(tmpdir(), 'lighthouse-'));

async function lighthouse(url, file) {
  await run('npx', ['-y', `lighthouse@${LIGHTHOUSE_VERSION}`, url,
    '--output=json', `--output-path=${file}`, '--quiet',
    '--only-categories=performance,accessibility,best-practices,seo',
    '--max-wait-for-load=45000',
    '--chrome-flags=--headless=new --no-sandbox --disable-gpu'], { timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  const lhr = JSON.parse(readFileSync(file, 'utf8'));
  if (lhr.runtimeError) throw new Error(lhr.runtimeError.message || lhr.runtimeError.code);
  return lhr;
}

async function measure(page, index) {
  const runs = [];
  let lastError = null;
  for (let i = 0; i < RUNS; i += 1) {
    // one retry per run: a single Chrome hiccup should not fail the job
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const lhr = await lighthouse(page.url, join(dir, `p${index}-r${i}-a${attempt}.json`));
        runs.push(scoresOf(lhr));
        break;
      } catch (e) {
        lastError = e.message.split('\n')[0];
      }
    }
  }
  if (!runs.length) return { ...page, error: `Lighthouse did not finish (${lastError})` };
  const scores = medianScores(runs);
  console.log(`${page.name}: ${JSON.stringify(scores)}`);
  return { ...page, scores };
}

const pages = ONLY ? PAGES.filter((p) => p.name === ONLY) : PAGES;
const rows = [];
for (const [i, page] of pages.entries()) {
  // eslint-disable-next-line no-await-in-loop
  rows.push(await measure(page, i));
}
const failures = verdict(rows);
const table = `## Lighthouse (mobile, median of ${RUNS})\n\n${summaryTable(rows)}\n\n${failures.length ? `**Fails:** ${failures.join('; ')}` : 'All pages within the thresholds.'}\n`;
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
console.log(table);
process.exit(failures.length ? 1 : 0);
