/* order 102: the nightly content health check, the pure part */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  h1Count, aboutErrors, wwwMedia, mainLinks, linkTarget, langMismatch, pageProblems, summarize, CHECKS, SPACING_MS,
} from '../tools/health/checks.mjs';

const G = 'https://main--dbg-com--moved-permanently.aem.live';
const E = 'https://main--dbg-eurex--moved-permanently.aem.live';
const page = (main, head = '') => `<html><head><title>T</title>${head}</head><body><header></header><main>${main}</main><footer></footer></body></html>`;

test('the checks and the spacing', () => {
  assert.deepEqual(CHECKS, ['status', 'h1', 'about-error', 'www-media', 'links', 'lang']);
  assert.ok(SPACING_MS >= 250);
});

test('h1Count and aboutErrors', () => {
  assert.equal(h1Count(page('<div><h1 id="x">A</h1><h2>B</h2></div>')), 1);
  assert.equal(h1Count(page('<h1>A</h1><div><h1>B</h1></div>')), 2);
  assert.equal(h1Count(page('<p>no heading</p>')), 0);
  assert.equal(h1Count(page('<p>&lt;h1&gt; in text</p>')), 0);
  assert.equal(aboutErrors(page('<img src="about:error"><picture><source srcset="about:error"></picture>')), 2);
  assert.equal(aboutErrors(page('<img src="./media_1.png">')), 0);
});

test('wwwMedia: images and media from www.deutsche-boerse.com or www.eurex.com; links to www pages are fine', () => {
  const html = page(`<picture><source srcset="https://www.eurex.com/a.webp 1x, https://main--x.aem.live/b.webp 2x"><img src="https://www.deutsche-boerse.com/resource/image/1.jpg"></picture>
    <video poster="https://www.eurex.com/p.jpg"><source src="https://www.deutsche-boerse.com/v.mp4"></video>
    <div style="background-image: url('https://www.eurex.com/bg.png')"></div>
    <a href="https://www.deutsche-boerse.com/dbg-de/x">a page on www</a><a href="https://www.eurex.com/doc.pdf">a PDF on www</a>
    <img src="./media_123.png">`, '<meta property="og:image" content="https://www.deutsche-boerse.com/og.jpg">');
  assert.deepEqual(wwwMedia(html).sort(), [
    'https://www.deutsche-boerse.com/og.jpg',
    'https://www.deutsche-boerse.com/resource/image/1.jpg',
    'https://www.deutsche-boerse.com/v.mp4',
    'https://www.eurex.com/a.webp',
    'https://www.eurex.com/bg.png',
    'https://www.eurex.com/p.jpg',
  ]);
  assert.deepEqual(wwwMedia(page('<img src="https://deutsche-boerse.goeslive.today/media_1.png">')), []);
  // order 103: the same servers without www (a share image on https://deutsche-boerse.com/… was missed)
  assert.deepEqual(wwwMedia(page('<img src="https://eurex.com/a.png">', '<meta property="og:image" content="https://deutsche-boerse.com/resource/blob/1/x.jpg">')).sort(), ['https://deutsche-boerse.com/resource/blob/1/x.jpg', 'https://eurex.com/a.png']);
});

test('mainLinks and linkTarget: the main area\'s internal links, mapped to where they are checked', () => {
  const html = `<header><a href="/nav-link">n</a></header><main><a href="/dbg-de/a#top">a</a><a href="b?x=1">b</a>
    <a href="#jump">j</a><a href="mailto:x@y.z">m</a><a href="https://www.eurex.com/x">www</a>
    <a href="https://deutsche-boerse.goeslive.today/dbg-de/c">c</a><a href="https://eurex.goeslive.today/ex-en/d">d</a>
    <a href="https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press">rss</a><a href="${E}/ex-en/e">e</a></main>`;
  assert.deepEqual(mainLinks(html), ['/dbg-de/a#top', 'b?x=1', '#jump', 'mailto:x@y.z', 'https://www.eurex.com/x',
    'https://deutsche-boerse.goeslive.today/dbg-de/c', 'https://eurex.goeslive.today/ex-en/d',
    'https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press', `${E}/ex-en/e`]);
  const from = `${G}/dbg-de/folder/page`;
  assert.equal(linkTarget('/dbg-de/a#top', from), `${G}/dbg-de/a`);
  assert.equal(linkTarget('b?x=1', from), `${G}/dbg-de/folder/b?x=1`);
  assert.equal(linkTarget('#jump', from), null);
  assert.equal(linkTarget('mailto:x@y.z', from), null);
  assert.equal(linkTarget('https://www.eurex.com/x', from), null, 'external: not ours to check');
  assert.equal(linkTarget('https://deutsche-boerse.goeslive.today/dbg-de/c', from), `${G}/dbg-de/c`);
  assert.equal(linkTarget('https://eurex.goeslive.today/ex-en/d', from), `${E}/ex-en/d`);
  assert.equal(linkTarget('https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press', from), 'https://deutsche-boerse.goeslive.today/api/news.rss?source=dbg-press', 'the Worker\'s routes on the brand host');
  assert.equal(linkTarget('/api/news', `${E}/ex-en/x`), 'https://eurex.goeslive.today/api/news');
  assert.equal(linkTarget(`${E}/ex-en/e`, from), `${E}/ex-en/e`);
});

test('langMismatch: the language the page gets against its folder', () => {
  assert.equal(langMismatch(page('<h1>x</h1>'), '/dbg-de/x', 'main--dbg-com--moved-permanently.aem.live'), null);
  assert.equal(langMismatch(page('<h1>x</h1>', '<meta name="lang" content="en">'), '/dbg-de/x', 'main--dbg-com--moved-permanently.aem.live'), 'the page says en, its folder /dbg-de/ de');
  assert.equal(langMismatch(page('x'), '/', 'main--dbg-eurex--moved-permanently.aem.live'), null, 'no language folder: nothing to compare');
});

test('pageProblems: every check of one page, with the reason', () => {
  const ok = {
    status: 200, url: `${G}/dbg-de/x`, finalUrl: `${G}/dbg-de/x`, path: '/dbg-de/x', html: page('<h1>X</h1><img src="./media_1.png">'),
  };
  assert.deepEqual(pageProblems(ok), []);
  assert.deepEqual(pageProblems({ ...ok, status: 404, html: 'Not found' }), [{ check: 'status', detail: '404' }]);
  const bad = pageProblems({
    ...ok, html: page('<h1>A</h1><h1>B</h1><img src="about:error"><img src="https://www.eurex.com/x.png">', '<meta name="lang" content="en">'),
  });
  assert.deepEqual(bad.map((p) => p.check), ['h1', 'about-error', 'www-media', 'lang']);
  assert.match(bad[0].detail, /2 h1/);
  assert.deepEqual(pageProblems({ ...ok, html: page('<p>x</p>') }), [{ check: 'h1', detail: '0 h1 (one expected)' }]);
});

test('summarize: counts per check, failing pages with reasons, broken links with the pages that link them', () => {
  const report = {
    pages: [
      { path: '/dbg-de/a', url: `${G}/dbg-de/a`, problems: [] },
      { path: '/dbg-de/b', url: `${G}/dbg-de/b`, problems: [{ check: 'h1', detail: '0 h1 (one expected)' }] },
      { path: '/ex-en/c', url: `${E}/ex-en/c`, problems: [], redirectedTo: `${E}/ex-en/c2` },
    ],
    links: [
      { url: `${G}/dbg-de/gone`, status: 404, from: ['/dbg-de/a', '/dbg-de/b'] },
      { url: `${G}/dbg-de/ok`, status: 200, from: ['/dbg-de/a'] },
    ],
  };
  const s = summarize(report);
  assert.equal(s.broken, true);
  assert.deepEqual(s.counts, {
    status: 0, h1: 1, 'about-error': 0, 'www-media': 0, links: 1, lang: 0,
  });
  assert.match(s.markdown, /\| Pages checked \| 3 \|/);
  assert.match(s.markdown, /\| Links checked \| 2 \|/);
  assert.match(s.markdown, /\| h1 \| 1 \|/);
  assert.match(s.markdown, /\/dbg-de\/b.*h1: 0 h1 \(one expected\)/);
  assert.match(s.markdown, /dbg-de\/gone.*404.*\/dbg-de\/a, \/dbg-de\/b/);
  assert.match(s.markdown, /Redirected \(not counted as broken\): 1/);
  assert.equal(summarize({ pages: report.pages.slice(0, 1), links: report.links.slice(1) }).broken, false);
});
