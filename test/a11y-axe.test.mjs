/* order 102: the accessibility gate (axe-core in CI), the pure part */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AXE_VERSION, PUPPETEER_VERSION, PAGES, FRAME_EXCEPTIONS, classify, verdict, axeTable,
} from '../tools/a11y/axe-report.mjs';
import { PAGES as LIGHTHOUSE_PAGES } from '../tools/lighthouse/scores.mjs';

const v = (id, impact, nodes = 1) => ({
  id, impact, help: `${id} help`, nodes: Array.from({ length: nodes }, (_, i) => ({ target: [`#n${i}`], html: `<x id="n${i}">` })),
});

test('pinned versions; the Lighthouse pages plus four', () => {
  assert.match(AXE_VERSION, /^\d+\.\d+\.\d+$/);
  assert.match(PUPPETEER_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(PAGES.length, 16);
  assert.deepEqual(PAGES.slice(0, 12).map((p) => p.url), LIGHTHOUSE_PAGES.map((p) => p.url));
  const extra = PAGES.slice(12).map((p) => new URL(p.url).pathname);
  assert.deepEqual(extra, [
    '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen',
    '/dbg-de/demo/graphql',
    '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/euro-bund-futures-137298',
    '/dbg-de/media/mediathek/mediathek',
  ]);
  assert.deepEqual(FRAME_EXCEPTIONS.map((e) => e.name), ['EQS (IR frames)', 'YouTube']);
});

test('classify: serious and critical only; our document never excused; only the named third-party frames are', () => {
  const results = [
    { frame: null, violations: [v('color-contrast', 'serious', 2), v('region', 'moderate'), v('button-name', 'critical')] },
    { frame: 'https://charts3.equitystory.com/teaser/deutsche-boerse-preview-one/German/t2/', violations: [v('frame-title', 'serious'), v('image-alt', 'critical')] },
    { frame: 'https://www.youtube-nocookie.com/embed/abc', violations: [v('aria-hidden-focus', 'serious')] },
    { frame: 'https://main--dbg-com--moved-permanently.aem.live/dbg-de/x', violations: [v('label', 'critical')] },
    { frame: 'https://widgets.example.com/w', violations: [v('link-name', 'serious')] },
  ];
  const { failing, excused } = classify(results);
  assert.deepEqual(failing.map((f) => [f.rule, f.impact, f.where, f.nodes]), [
    ['color-contrast', 'serious', 'page', 2],
    ['button-name', 'critical', 'page', 1],
    ['label', 'critical', 'frame main--dbg-com--moved-permanently.aem.live', 1],
    ['link-name', 'serious', 'frame widgets.example.com', 1],
  ]);
  assert.deepEqual(excused.map((e) => [e.rule, e.exception]), [
    ['frame-title', 'EQS (IR frames)'], ['image-alt', 'EQS (IR frames)'], ['aria-hidden-focus', 'YouTube'],
  ]);
  assert.deepEqual(failing[0].targets, ['#n0', '#n1']);
});

test('verdict and axeTable: fails on any serious or critical of ours; a row per page, excused frames named', () => {
  const rows = [
    { name: 'Home', url: 'https://h/dbg-de', failing: [], excused: [] },
    { name: 'IR', url: 'https://h/ir', failing: [], excused: [{ rule: 'frame-title', impact: 'serious', exception: 'EQS (IR frames)', nodes: 1 }] },
    {
      name: 'Bad', url: 'https://h/bad', failing: [{ rule: 'color-contrast', impact: 'serious', where: 'page', nodes: 2, targets: ['.a', '.b'], help: 'Elements must meet minimum color contrast ratio thresholds' }], excused: [],
    },
    { name: 'Down', url: 'https://h/down', error: 'navigation timeout' },
  ];
  assert.deepEqual(verdict(rows), ['Bad: color-contrast (serious, 2 elements: .a, .b)', 'Down: navigation timeout']);
  assert.deepEqual(verdict(rows.slice(0, 2)), []);
  const table = axeTable(rows);
  assert.match(table, /^\| Page \| Serious or critical \(ours\) \| Excused \(named third-party frames\) \|/m);
  assert.match(table, /\| \[Home\]\(https:\/\/h\/dbg-de\) \| 0 \| – \|/);
  assert.match(table, /\| \[IR\]\(https:\/\/h\/ir\) \| 0 \| frame-title \(EQS \(IR frames\)\) \|/);
  assert.match(table, /\| \[Bad\]\(https:\/\/h\/bad\) \| 1 ❌ color-contrast \(serious, 2\) \| – \|/);
  assert.match(table, /Down.*navigation timeout/);
});
