#!/usr/bin/env node
/**
 * The accessibility gate (order 102): axe-core (pinned) on 12 pages on aem.live, in headless
 * Chrome via puppeteer-core (pinned), our document and each frame separately; fails on any
 * serious or critical violation of ours. Only the named third-party frames are excused
 * (axe-report.mjs). Writes the job summary ($GITHUB_STEP_SUMMARY, else stdout) and exits 1 on a
 * failure.
 *
 *   A11Y_MODULES=<dir with node_modules of axe-core and puppeteer-core> node tools/a11y/axe.mjs
 *     [--only "GraphQL demo"]
 *
 * CHROME_PATH: the Chrome to use (default: Google Chrome of the GitHub runner).
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import {
  AXE_VERSION, PAGES, axeTable, classify, verdict,
} from './axe-report.mjs';

const modules = process.env.A11Y_MODULES || process.cwd();
const require = createRequire(join(modules, 'noop.js'));
const puppeteer = require('puppeteer-core');
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const installed = require('axe-core/package.json').version;
if (installed !== AXE_VERSION) throw new Error(`axe-core ${installed} installed, ${AXE_VERSION} pinned`);
const only = (() => {
  const i = process.argv.indexOf('--only');
  return i > 0 ? process.argv[i + 1] : null;
})();

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function audit(browser, page) {
  const tab = await browser.newPage();
  try {
    await tab.setViewport({ width: 1280, height: 900 });
    await tab.goto(page.url, { waitUntil: 'networkidle2', timeout: 60000 });
    // the blocks decorate after load; lazy frames (EQS) load when scrolled into view
    await tab.waitForFunction(() => !document.querySelector('[data-block-status="loading"], [data-section-status="loading"]'), { timeout: 15000 }).catch(() => {});
    await tab.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => { setTimeout(r, 150); });
      }
      window.scrollTo(0, 0);
    });
    await sleep(2500);
    const results = [];
    for (const frame of tab.frames()) {
      const isMain = frame === tab.mainFrame();
      const url = frame.url();
      if (!isMain && !/^https?:/.test(url)) continue; // eslint-disable-line no-continue
      try {
        // eslint-disable-next-line no-await-in-loop
        await frame.evaluate(axeSource);
        // eslint-disable-next-line no-await-in-loop
        const r = await frame.evaluate(() => window.axe.run(document, { iframes: false, resultTypes: ['violations'] }));
        results.push({ frame: isMain ? null : url, violations: r.violations });
      } catch (e) {
        if (isMain) throw e;
        results.push({ frame: url, violations: [], error: e.message });
      }
    }
    return { ...page, ...classify(results), frames: results.length - 1 };
  } finally {
    await tab.close();
  }
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
});
const rows = [];
try {
  for (const page of PAGES.filter((p) => !only || p.name === only)) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const row = await audit(browser, page);
      console.log(`${page.name}: ${row.failing.length} ours, ${row.excused.length} excused, ${row.frames} frames`);
      rows.push(row);
    } catch (e) {
      rows.push({ ...page, error: e.message.split('\n')[0] });
    }
  }
} finally {
  await browser.close();
}
const failures = verdict(rows);
const text = `## Accessibility (axe-core ${AXE_VERSION})\n\n${axeTable(rows)}\n\n${failures.length ? `**Fails:**\n\n${failures.map((f) => `- ${f}`).join('\n')}` : 'No serious or critical violation in our markup.'}\n`;
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
console.log(text);
process.exit(failures.length ? 1 : 0);
