/* order 158: an IR list whose www total fits the bounds (300 items, 6 pages of 50) is read whole, as www shows it, whatever the age of its entries; the 3-year cut applies only to a longer list or one whose total www does not name; the press lists keep their 12 months */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IR_PAGING, PRESS_PAGING, readIrList, readPagedList, wholeList, newsSourceUrl,
} from '../tools/workers/dbg-edge/src/api/news.js';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const page = (dates, total, action) => `<html><body>${total === null ? '' : `<span class="hits-sl-result-count">${total.toLocaleString('de-DE')} Ergebnisse</span>`}
  <form class="hits-sl-header" action="${action}" data-module="m03-search-site-functions"></form>
  <div class="search-result-hits">${dates.map((d, i) => `<div class="search-result-hit"><p class="search-hit-teaser-date">${fmt(d)}</p>
  <a class="search-hit-download-title" href="/dbg-de/ir/a-${d.getTime()}-${i}">Meldung ${fmt(d)}</a></div>`).join('')}</div></body></html>`;
/** n dates, one every stepDays back from NOW */
const dates = (n, stepDays, fromDaysAgo = 0) => Array.from({ length: n }, (_, i) => new Date(NOW - (fromDaysAgo + i * stepDays) * 86400000));

/** fake www for one list: its page (the first 10) and its search pages of 50 */
function www(all, total, source = 'dbg-ad-hoc', lang = 'de') {
  const action = `${new URL(newsSourceUrl(source, lang)).pathname}/3384620!search`;
  const calls = [];
  const fetchPage = async (url) => {
    calls.push(url);
    if (!url.includes('!search')) return page(all.slice(0, 10), total, action);
    const n = Number(new URL(url).searchParams.get('pageNum'));
    return page(all.slice(n * 50, n * 50 + 50), total, action);
  };
  return { calls, fetchPage };
}

test('wholeList: a known total within 300 items and 6 pages of 50', () => {
  assert.equal(wholeList(43, IR_PAGING), true);
  assert.equal(wholeList(285, IR_PAGING), true);
  assert.equal(wholeList(300, IR_PAGING), true);
  assert.equal(wholeList(301, IR_PAGING), false);
  assert.equal(wholeList(null, IR_PAGING), false, 'www names no total: the 3-year cut');
  assert.equal(wholeList(43, PRESS_PAGING), false, 'the press lists keep their 12 months');
  assert.equal(IR_PAGING.whole, true);
});

test('readIrList: the ad-hoc list (43 entries from 2003 on) is read whole, 2 requests', async () => {
  const all = dates(43, 200);
  assert.ok(all[42].toISOString() < '2004-01-01');
  const f = www(all, 43);
  const r = await readIrList('dbg-ad-hoc', 'de', { now: NOW, fetchPage: f.fetchPage });
  assert.equal(r.items.length, 43);
  assert.equal(r.total, 43);
  assert.equal(r.partial, false);
  assert.equal(f.calls.length, 2, 'the list page and one page of 50');
});

test('readIrList: voting rights (285 from 2014) whole in 7 requests; other regulatory (190) in 5', async () => {
  const vr = www(dates(285, 15), 285, 'dbg-voting-rights', 'de');
  const r = await readIrList('dbg-voting-rights', 'de', { now: NOW, fetchPage: vr.fetchPage });
  assert.deepEqual([r.items.length, vr.calls.length], [285, 7]);
  const reg = www(dates(190, 33), 190, 'dbg-regulatory', 'en');
  const g = await readIrList('dbg-regulatory', 'en', { now: NOW, fetchPage: reg.fetchPage });
  assert.deepEqual([g.items.length, reg.calls.length], [190, 5]);
});

test('readIrList: a list longer than 300, or without a total, keeps the 3-year cut (and the first 10 whatever their age)', async () => {
  const long = www(dates(400, 10), 400, 'dbg-voting-rights', 'de');
  const r = await readIrList('dbg-voting-rights', 'de', { now: NOW, fetchPage: long.fetchPage });
  assert.ok(r.items.every((i) => i.date >= '2023-12-02'));
  assert.equal(r.items.length, 110);
  const unnamed = www(dates(43, 200), null);
  const u = await readIrList('dbg-ad-hoc', 'de', { now: NOW, fetchPage: unnamed.fetchPage });
  assert.equal(u.items.length, 10, 'as before: the first page\'s 10');
});

test('readPagedList: a press list with a small total still stops at 12 months', async () => {
  const f = www(dates(60, 30), 60, 'dbg-press', 'de');
  const r = await readPagedList('dbg-press', 'de', { now: NOW, fetchPage: f.fetchPage });
  assert.ok(r.items.every((i) => i.date >= '2025-12-02'));
});

test('cachedNews: a partial answer on a miss starts the background read at once, which completes the entry for the next visitor', async () => {
  const { cachedNews } = await import('../tools/workers/dbg-edge/src/api/news-cache.js');
  const store = new Map();
  const NEWS_CACHE = {
    match: async (req) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res.clone()); },
  };
  const now = Date.parse('2026-12-02T12:00:00Z');
  const env = { NEWS_CACHE, NEWS_CLOCK: () => now };
  const calls = [];
  const body = (n, partial) => JSON.stringify({ items: Array.from({ length: n }, (_, i) => ({ url: `/x${i}` })), total: 285, meta: { ...(partial ? { partial: true } : {}) } });
  const compute = async ({ background = false } = {}) => {
    calls.push(background);
    return new Response(background ? body(285, false) : body(150, true), { headers: { 'content-type': 'application/json' } });
  };
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };
  const url = new URL('https://deutsche-boerse.goeslive.today/api/news?source=dbg-voting-rights&lang=de&limit=300');
  const first = await (await cachedNews(url, env, compute, ctx)).json();
  assert.equal(first.items.length, 150, 'the visitor gets what was read in time');
  assert.deepEqual(calls, [false, true], 'and the background read starts at once');
  await Promise.all(waits);
  const second = await (await cachedNews(url, env, compute, ctx)).json();
  assert.equal(second.items.length, 285, 'the next visitor gets the whole list');
  assert.deepEqual(calls, [false, true], 'from the cache');
});
