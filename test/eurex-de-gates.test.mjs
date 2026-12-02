/* order 151: German Eurex in the quality gates: Lighthouse and axe pages, the nightly content health run's folders, the status probes */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGES as LIGHTHOUSE_PAGES, THRESHOLDS, EXCEPTIONS } from '../tools/lighthouse/scores.mjs';
import { PAGES as AXE_PAGES, FRAME_EXCEPTIONS } from '../tools/a11y/axe-report.mjs';
import { folderCounts, summarize } from '../tools/health/checks.mjs';
import { CHECKS } from '../tools/workers/dbg-edge/src/status.js';

const GERMAN = [
  '/ex-de',
  '/ex-de/maerkte/idx/dax/dax-futures-141170',
  '/ex-de/ressourcen/rundschreiben',
  '/ex-de/handel/teilnehmerlisten/boersenmitglieder',
];
const pathOf = (p) => new URL(p.url).pathname;

test('Lighthouse: four German Eurex pages on aem.live beside the English ones; thresholds and the one exception unchanged', () => {
  const eurex = LIGHTHOUSE_PAGES.filter((p) => p.site === 'dbg-eurex');
  assert.deepEqual(eurex.filter((p) => pathOf(p).startsWith('/ex-de')).map(pathOf), GERMAN);
  assert.equal(eurex.filter((p) => !pathOf(p).startsWith('/ex-de')).length, 4, 'the English Eurex pages stay');
  eurex.forEach((p) => assert.match(p.url, /^https:\/\/main--dbg-eurex--moved-permanently\.aem\.live\//));
  assert.equal(new Set(LIGHTHOUSE_PAGES.map((p) => p.name)).size, LIGHTHOUSE_PAGES.length, 'names are unique');
  assert.deepEqual(THRESHOLDS, { performance: 85, accessibility: 95, 'best-practices': 90 });
  assert.equal(EXCEPTIONS.length, 1);
});

test('axe: the Lighthouse pages (with the German ones) plus the four extra; frame exceptions unchanged', () => {
  assert.deepEqual(AXE_PAGES.slice(0, LIGHTHOUSE_PAGES.length).map((p) => p.url), LIGHTHOUSE_PAGES.map((p) => p.url));
  GERMAN.forEach((path) => assert.ok(AXE_PAGES.some((p) => pathOf(p) === path), path));
  assert.equal(AXE_PAGES.length, 16);
  assert.deepEqual(FRAME_EXCEPTIONS.map((e) => e.name), ['EQS (IR frames)', 'YouTube']);
});

const page = (brand, path, problems = []) => ({ brand, path, url: `https://x${path}`, problems });

test('folderCounts: pages per language folder of each brand; others apart', () => {
  const pages = [page('dbg', '/dbg-de'), page('dbg', '/dbg-en/x'), page('eurex', '/ex-de'), page('eurex', '/ex-de/handel'), page('eurex', '/ex-en'), page('eurex', '/')];
  assert.deepEqual(folderCounts(pages), {
    '/dbg-de': 1, '/dbg-en': 1, '/ex-de': 2, '/ex-en': 1, other: 1,
  });
  assert.deepEqual(folderCounts([]), {
    '/dbg-de': 0, '/dbg-en': 0, '/ex-de': 0, '/ex-en': 0, other: 0,
  });
});

test('summarize: the pages per folder in the summary; a whole run with no German Eurex page is broken, a --limit run is not', () => {
  const pages = [page('dbg', '/dbg-de'), page('dbg', '/dbg-en'), page('eurex', '/ex-en'), page('eurex', '/ex-de')];
  const full = summarize({ pages, links: [] }, { requireFolders: true });
  assert.equal(full.broken, false);
  assert.match(full.markdown, /\| Pages in \/ex-de \| 1 \|/);
  assert.deepEqual(full.folders, {
    '/dbg-de': 1, '/dbg-en': 1, '/ex-de': 1, '/ex-en': 1, other: 0,
  });
  const noGerman = pages.filter((p) => !p.path.startsWith('/ex-de'));
  const missing = summarize({ pages: noGerman, links: [] }, { requireFolders: true });
  assert.equal(missing.broken, true);
  assert.match(missing.markdown, /No pages in \/ex-de/);
  assert.equal(summarize({ pages: noGerman, links: [] }).broken, false, 'a --limit run checks what it was given');
});

test('status probes: the German Eurex home and the German circulars list; 15 subrequests per run', () => {
  const ids = CHECKS.map((c) => c.id);
  assert.ok(ids.includes('pages-eurex-de'));
  assert.ok(ids.includes('news-eurex-circulars-de'));
  assert.deepEqual(CHECKS.find((c) => c.id === 'pages-eurex-de').page, { site: 'dbg-eurex', path: '/ex-de' });
  assert.equal(CHECKS.find((c) => c.id === 'news-eurex-circulars-de').lang, 'de');
  assert.equal(new Set(ids).size, ids.length);
  // pages and news: one each; quotes: 2; database and dark-site copies: 1 each; GraphQL: 0; the write: 1
  const subrequests = CHECKS.reduce((n, c) => n + (c.page || c.news ? 1 : { 'quotes-eurex': 2, database: 1, 'darksite-copies': 1 }[c.id] || 0), 1);
  assert.equal(subrequests, 15);
});
