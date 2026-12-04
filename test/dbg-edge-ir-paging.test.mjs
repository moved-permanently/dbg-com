/* order 105: the IR lists read further list pages of www, bounded, one page at a time */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  IR_PAGING, irSearchAction, irPageUrl, readIrList, maxLimit,
} from '../tools/workers/dbg-edge/src/api/news.js';
import { runStatusProbes } from '../tools/workers/dbg-edge/src/status.js';

const ACTION = '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings/3384616!search';
const LIST = 'https://www.deutsche-boerse.com/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings';
const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/** a www list page with hits on the given days (Date) and the search form */
const page = (days, action = ACTION) => `<html><body><form class="hits-sl-header" action="${action}" data-module="m03-search-site-functions"></form>
  <div class="search-result-hits">${days.map((d, i) => `<div class="search-result-hit"><p class="search-hit-teaser-date">${fmt(d)}</p>
  <a class="search-hit-download-title" href="/dbg-en/ir/x-${d.getTime()}-${i}">Notification ${fmt(d)}</a></div>`).join('')}</div></body></html>`;
const NOW = Date.parse('2026-12-01T12:00:00Z');
/** n hits, one every `stepDays` days back from `from` */
const days = (n, fromDaysAgo = 0, stepDays = 7) => Array.from({ length: n }, (_, i) => new Date(NOW - (fromDaysAgo + i * stepDays) * 86400000));

test('the bounds: 50 a page, at most 300 items, 3 years, 6 pages; limit up to 300 for the IR lists (and since order 114 the press lists)', () => {
  assert.deepEqual({ ...IR_PAGING, budgetMs: undefined }, {
    perPage: 50, maxItems: 300, years: 3, maxPages: 6, budgetMs: undefined, whole: true,
  });
  assert.ok(IR_PAGING.budgetMs > 0);
  ['dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory'].forEach((s) => assert.equal(maxLimit(s), 300, s));
  ['feeds', 'all'].forEach((s) => assert.equal(maxLimit(s), 50, s));
});

test('irSearchAction and irPageUrl: the list\'s search action, a page of 50', () => {
  assert.equal(irSearchAction(page([])), ACTION);
  assert.equal(irSearchAction('<html>no form</html>'), null);
  assert.equal(irPageUrl(ACTION, 2), `https://www.deutsche-boerse.com${ACTION}?query=&hitsPerPage=50&pageNum=2`);
});

/** fake www: the first page and the 50-item pages */
function www(pagesOf50, { failAt = null, first = days(10) } = {}) {
  const calls = [];
  const fetchPage = async (url) => {
    calls.push(url);
    if (url === LIST) return page(first);
    const n = Number(new URL(url).searchParams.get('pageNum'));
    if (failAt === n) throw Object.assign(new Error('upstream did not answer within 4000 ms: www.deutsche-boerse.com'), { status: 502 });
    return page(pagesOf50[n] || []);
  };
  return { calls, fetchPage };
}

test('readIrList: pages one at a time until a short page; items newest first, no doubles', async () => {
  const f = www([days(50), days(50, 350), days(20, 700)]);
  const r = await readIrList('dbg-voting-rights', 'en', { now: NOW, fetchPage: f.fetchPage });
  assert.equal(r.items.length, 120);
  assert.equal(r.partial, false);
  assert.equal(r.pages, 4, 'the first page and three pages of 50');
  assert.deepEqual(f.calls.slice(1).map((u) => new URL(u).searchParams.get('pageNum')), ['0', '1', '2']);
  assert.equal(new Set(r.items.map((i) => i.url)).size, 120);
});

test('readIrList: stops at 3 years, and at 300 items', async () => {
  const old = www([days(50), days(50, 350, 10), days(50, 850, 10), days(50, 1350, 10)]);
  const r = await readIrList('dbg-voting-rights', 'en', { now: NOW, fetchPage: old.fetchPage });
  assert.ok(r.items.every((i) => i.date >= '2023-12-01'), 'nothing older than 3 years');
  assert.equal(old.calls.length, 4, 'no page after the one that reached 3 years back');
  const many = www(Array.from({ length: 10 }, (_, p) => days(50, p * 50, 1)));
  const m = await readIrList('dbg-voting-rights', 'en', { now: NOW, fetchPage: many.fetchPage });
  assert.equal(m.items.length, 300);
  assert.equal(many.calls.length, 1 + IR_PAGING.maxPages);
});

test('readIrList: a page that fails keeps what was read and marks it partial; no search form: the first page, partial', async () => {
  const f = www([days(50), days(50, 350)], { failAt: 1 });
  const r = await readIrList('dbg-voting-rights', 'en', { now: NOW, fetchPage: f.fetchPage });
  assert.equal(r.items.length, 50);
  assert.equal(r.partial, true);
  const noForm = await readIrList('dbg-voting-rights', 'en', { now: NOW, fetchPage: async () => '<div class="search-result-hit"><p class="search-hit-teaser-date">Nov 17, 2026</p><a class="search-hit-download-title" href="/x">X</a></div>' });
  assert.deepEqual([noForm.items.length, noForm.partial], [1, true]);
});

test('readIrList: the time budget ends paging early, partial', async () => {
  let t = 0;
  const f = www([days(50), days(50, 350), days(50, 700)]);
  const r = await readIrList('dbg-voting-rights', 'en', {
    now: NOW, fetchPage: f.fetchPage, clock: () => { t += IR_PAGING.budgetMs / 2; return t; },
  });
  assert.equal(r.partial, true);
  assert.ok(r.items.length < 150);
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('GET /api/news: an IR list answers up to 300 items from several pages, the same shape; others stay at 50', async () => {
  const pages = [days(50, 0, 3), days(50, 150, 3), days(30, 300, 3)];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    // the search action lies under the list's path: check it first
    if (url.includes('!search')) return new Response(page(pages[Number(new URL(url).searchParams.get('pageNum'))] || []));
    if (url.startsWith(LIST)) return new Response(page(days(10, 0, 3)));
    return new Response('', { status: 404 });
  };
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=dbg-voting-rights&lang=en&limit=300'), { ORIGINS }, { waitUntil: () => {} });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 130);
  // the same shape plus total and more since order 108 (compatible: nothing removed or renamed)
  assert.deepEqual(Object.keys(body).sort(), ['items', 'meta', 'more', 'total']);
  // and showcaseUrl since order 111, topic and teaser since order 124
  assert.deepEqual(Object.keys(body.items[0]).sort(), ['date', 'link', 'showcaseUrl', 'source', 'tags', 'teaser', 'title', 'topic', 'url']);
  assert.equal(body.meta.partial, undefined, 'complete: no partial flag');
  const ten = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=dbg-voting-rights&lang=en&limit=10'), { ORIGINS }, { waitUntil: () => {} })).json();
  assert.equal(ten.items.length, 10);
});

test('the status probe of an IR source still reads only the first page', async () => {
  const calls = [];
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    if (url.includes('deutsche-boerse.com')) return new Response(page(days(10)));
    return new Response('', { status: 200 });
  };
  await runStatusProbes({ ORIGINS }, new Date(NOW)).catch(() => {});
  assert.equal(calls.filter((u) => u.includes('!search')).length, 0);
});

test('readIrList: never fewer than the first page\'s 10 newest, also when they are older than 3 years (ad-hoc lists)', async () => {
  // 12 announcements over 5 years: only 3 within 3 years, but the first page showed 10
  const spread = days(12, 0, 150);
  const f = www([spread], { first: spread.slice(0, 10) });
  // the fake www serves the voting-rights list; the rule is the same for every IR source
  const r = await readIrList('dbg-voting-rights', 'en', { now: NOW, fetchPage: f.fetchPage });
  assert.equal(r.items.length, 10);
  assert.equal(r.partial, false);
});
