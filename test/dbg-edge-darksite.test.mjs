/* order 83: the dark site of both brands (manual switch, webhook, origin failure) */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  darksiteRows, darksiteTarget, darksiteLang, darksitePath, cleanDarkHtml, darkPage, resetDarksite,
} from '../tools/workers/dbg-edge/src/darksite.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return {
    prepare: (sql) => statement(sql),
    batch: async (list) => Promise.all(list.map((s) => s.all())),
    exec: async (sql) => { db.exec(sql); return { count: 1 }; },
    sql: db,
  };
}

const G = 'https://deutsche-boerse.goeslive.today';
const E = 'https://eurex.goeslive.today';
const SHEET = 'https://main--dbg-com--moved-permanently.aem.page/darksite.json';
const DOC = {
  'dbg-de': '<div><h1>Wichtiger Hinweis</h1><p>Unsere Website ist vorübergehend eingeschränkt.</p><p>Presse: <a href="mailto:media-relations@deutsche-boerse.com">media-relations@deutsche-boerse.com</a></p><p><a href="https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen">Ad-hoc-Meldungen</a></p><script>alert(1)</script><picture><img src="./media_1.png"></picture><div class="metadata"><div><div>Title</div><div>Dark Site</div></div></div></div>',
  'dbg-en': '<div><h1>Important notice</h1><p>Our website is temporarily limited.</p></div>',
  'eurex-en': '<div><h1>Important notice</h1><p>The Eurex website is temporarily limited.</p><iframe src="https://example.com"></iframe></div>',
};
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

function env(extra = {}) {
  let now = Date.parse('2027-01-05T09:00:00Z');
  return {
    ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
    IMPORTS: d1(),
    IMPORT_TOKEN: 'import-token',
    ADMIN_API_KEY: 'admin-key',
    OVERLAY_TOKEN: 'overlay-token',
    GATE_COOKIE_KEY: 'cookie-key',
    DARKSITE_SHEET: SHEET,
    DARKSITE_CLOCK: () => now,
    tick: (ms) => { now += ms; },
    ...extra,
  };
}

/** the origins: the sheet answers `sheet`, pages answer normally unless `origin` says down/hang */
function withFetch({ sheet = [], origin = 'up' } = {}) {
  const calls = [];
  globalThis.fetch = (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    const signal = init.signal || req.signal;
    if (url.startsWith(SHEET)) return Promise.resolve(Response.json({ data: typeof sheet === 'function' ? sheet() : sheet }));
    const doc = /main--(dbg-com|dbg-eurex)--moved-permanently\.aem\.(live|page)\/(dbg-de|dbg-en|ex-en)\/darksite\.plain\.html/.exec(url);
    if (doc) return Promise.resolve(new Response(DOC[doc[1] === 'dbg-eurex' ? 'eurex-en' : doc[3]]));
    if (/\.json(\?|$)/.test(url)) return Promise.resolve(new Response('', { status: 404 }));
    if (/\/icons\/(dbg-logo|eurex-logo)\.svg/.test(url)) return Promise.resolve(new Response(LOGO, { headers: { 'content-type': 'image/svg+xml' } }));
    const current = typeof origin === 'function' ? origin() : origin;
    if (current === 'down') return Promise.reject(new TypeError('fetch failed'));
    if (current === '503') return Promise.resolve(new Response('upstream error', { status: 503 }));
    if (current === 'hang') {
      return new Promise((resolve, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); });
    }
    return Promise.resolve(new Response(`<html><body>normal page ${new URL(url).pathname}</body></html>`, { headers: { 'content-type': 'text/html' } }));
  };
  return calls;
}

const get = (e, url, init = {}) => worker.fetch(new Request(url, init), e, { waitUntil: () => {} });
const cron = async (e) => {
  const waits = [];
  await worker.scheduled({ scheduledTime: e.DARKSITE_CLOCK(), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
};

test('darksiteRows: one row per brand with on/off and an optional message; brand and on in several spellings', () => {
  assert.deepEqual(darksiteRows({
    data: [
      { Brand: 'Deutsche Börse Group', Darksite: 'on', Message: 'Wir arbeiten an einer Störung.' },
      { brand: 'eurex', 'dark site': 'aus' },
    ],
  }), { dbg: { on: true, message: 'Wir arbeiten an einer Störung.' }, eurex: { on: false, message: '' } });
  ['on', 'an', 'ja', 'yes', 'true', '1', 'x', 'ON'].forEach((v) => assert.equal(darksiteRows({ data: [{ brand: 'dbg', darksite: v }] }).dbg.on, true, v));
  ['off', 'aus', 'nein', '', '0'].forEach((v) => assert.equal(darksiteRows({ data: [{ brand: 'group', darksite: v }] }).dbg.on, false, v));
  assert.deepEqual(darksiteRows(null), { dbg: { on: false, message: '' }, eurex: { on: false, message: '' } });
});

test('darksiteTarget: pages are replaced; APIs, status pages, the sign-in, fragments and static files are not', () => {
  ['/', '/dbg-de', '/dbg-en/about-us', '/ex-en/markets', '/dbg-de/x.html'].forEach((p) => assert.equal(darksiteTarget(p, 'GET'), true, p));
  ['/api/news', '/api/darksite', '/migration-status', '/migration-status/freigaben', '/_dbg-auth/callback', '/_archive/x',
    '/_overlay/x', '/scripts/scripts.js', '/styles/styles.css', '/icons/dbg-logo.svg', '/media_1234567890abcdef1234567890abcdef12345678.png',
    '/robots.txt', '/nav.plain.html', '/query-index.json', '/favicon.ico'].forEach((p) => assert.equal(darksiteTarget(p, 'GET'), false, p));
  assert.equal(darksiteTarget('/dbg-de', 'POST'), false);
  assert.equal(darksiteTarget('/dbg-de', 'HEAD'), true);
});

test('darksiteLang and darksitePath: the visitor\'s language; Eurex in English', () => {
  assert.equal(darksiteLang('dbg', '/dbg-en/about-us', 'de-DE'), 'en');
  assert.equal(darksiteLang('dbg', '/dbg-de', 'en-GB'), 'de');
  assert.equal(darksiteLang('dbg', '/', 'en-GB,en;q=0.9,de;q=0.8'), 'en');
  assert.equal(darksiteLang('dbg', '/', 'de-DE,de;q=0.9,en;q=0.8'), 'de');
  assert.equal(darksiteLang('dbg', '/', ''), 'de');
  assert.equal(darksiteLang('eurex', '/ex-en', 'de-DE'), 'en');
  assert.equal(darksitePath('dbg', 'de'), '/dbg-de/darksite');
  assert.equal(darksitePath('dbg', 'en'), '/dbg-en/darksite');
  assert.equal(darksitePath('eurex', 'en'), '/ex-en/darksite');
});

test('cleanDarkHtml: the document\'s text and links; no scripts, frames, images or metadata', () => {
  const html = cleanDarkHtml(DOC['dbg-de']);
  assert.match(html, /<h1>Wichtiger Hinweis<\/h1>/);
  assert.match(html, /href="mailto:media-relations@deutsche-boerse.com"/);
  assert.match(html, /ad-hoc-meldungen/);
  assert.doesNotMatch(html, /<script|alert|<img|<picture|metadata|Dark Site/);
  assert.doesNotMatch(cleanDarkHtml(DOC['eurex-en']), /<iframe/);
});

test('darkPage: one standalone page: language, title, noindex, inline logo and style, the message escaped, nothing loaded from elsewhere', () => {
  const html = darkPage({
    brand: 'dbg', lang: 'de', body: '<h1>Wichtiger Hinweis</h1>', logo: LOGO, message: 'Störung <b>seit</b> 9 Uhr',
  });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="de">/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /<title>[^<]*Deutsche Börse Group[^<]*<\/title>/);
  assert.match(html, /<svg/);
  assert.match(html, /<style>/);
  assert.match(html, /Störung &lt;b&gt;seit&lt;\/b&gt; 9 Uhr/);
  assert.doesNotMatch(html, /<script|<link[^>]+stylesheet|\ssrc="http/);
  assert.match(darkPage({ brand: 'eurex', lang: 'en', body: '<h1>x</h1>', logo: LOGO }), /<title>[^<]*Eurex/);
});

test('the cron keeps a copy of every dark site (both brands, each language) with its logo', async () => {
  resetDarksite();
  const e = env();
  withFetch();
  await cron(e);
  const rows = e.IMPORTS.sql.prepare('SELECT brand, lang, length(body) AS n, length(logo) AS l FROM darksite_copies ORDER BY brand, lang').all();
  assert.deepEqual(rows.map((r) => `${r.brand}-${r.lang}`), ['dbg-de', 'dbg-en', 'eurex-en']);
  assert.ok(rows.every((r) => r.n > 20 && r.l > 20));
});

test('manual switch: the sheet row on -> every page of that brand answers its dark site in the visitor\'s language, no-store; the rest keeps working', async () => {
  resetDarksite();
  const e = env();
  withFetch({ sheet: [{ brand: 'dbg', darksite: 'on', message: 'Störung seit 9 Uhr' }] });
  await cron(e);
  const de = await get(e, `${G}/dbg-de/investor-relations`);
  assert.equal(de.status, 200);
  assert.equal(de.headers.get('x-darksite'), 'on');
  assert.equal(de.headers.get('cache-control'), 'no-store');
  const html = await de.text();
  assert.match(html, /Wichtiger Hinweis/);
  assert.match(html, /Störung seit 9 Uhr/);
  assert.match(await (await get(e, `${G}/dbg-en/about-us`)).text(), /Important notice/);
  assert.match(await (await get(e, `${G}/`, { headers: { 'accept-language': 'en-US,en;q=0.9' } })).text(), /Important notice/);
  assert.match(await (await get(e, `${G}/scripts/scripts.js`)).text(), /normal page/, 'code still loads');
  assert.equal((await get(e, `${G}/api/darksite`)).status, 200, 'the status API works');
  assert.notEqual((await get(e, `${G}/migration-status`)).headers.get('x-darksite'), 'on', 'the status pages keep their gate');
  assert.match(await (await get(e, `${E}/ex-en/markets`)).text(), /normal page/, 'the other brand is not affected');
});

test('manual switch: the sheet is read at most every 30 s, so on and off take effect within about 30 s', async () => {
  resetDarksite();
  const e = env();
  let row = 'on';
  const calls = withFetch({ sheet: () => [{ brand: 'eurex', darksite: row }] });
  await cron(e);
  assert.equal((await get(e, `${E}/ex-en`)).headers.get('x-darksite'), 'on');
  row = 'off';
  const sheetReads = () => calls.filter((c) => c.startsWith(SHEET)).length;
  const before = sheetReads();
  assert.equal((await get(e, `${E}/ex-en`)).headers.get('x-darksite'), 'on', 'within 30 s the cached row holds');
  assert.equal(sheetReads(), before);
  e.tick(31000);
  assert.equal((await get(e, `${E}/ex-en`)).headers.get('x-darksite'), null, 'after 30 s the normal site is back');
});

test('automatic switch: the origin fails, answers 5xx or does not answer -> pages get the dark-site copy; static files do not', async () => {
  resetDarksite();
  const e = env({ ORIGIN_TIMEOUT_MS: '50' });
  withFetch();
  await cron(e);
  withFetch({ origin: 'down' });
  const down = await get(e, `${G}/dbg-de/media`);
  assert.equal(down.status, 200);
  assert.equal(down.headers.get('x-darksite'), 'origin');
  assert.match(await down.text(), /Wichtiger Hinweis/);
  withFetch({ origin: '503' });
  assert.equal((await get(e, `${E}/ex-en/markets`)).headers.get('x-darksite'), 'origin');
  withFetch({ origin: 'hang' });
  const started = Date.now();
  const hung = await get(e, `${G}/dbg-en/media`);
  assert.equal(hung.headers.get('x-darksite'), 'origin');
  assert.ok(Date.now() - started < 2000);
  withFetch({ origin: 'down' });
  const asset = await get(e, `${G}/scripts/scripts.js`);
  assert.equal(asset.status, 502, 'code and media keep their error');
  assert.equal(asset.headers.get('x-darksite'), null);
});

test('webhook: POST /api/darksite/switch with the token (Bearer or cf-webhook-auth) switches a brand on and off', async () => {
  resetDarksite();
  const e = env();
  withFetch();
  await cron(e);
  const post = (q, headers = {}) => get(e, `${G}/api/darksite/switch${q}`, { method: 'POST', headers, body: JSON.stringify({ name: 'Advanced DDoS Attack Alert' }) });
  assert.equal((await post('?brand=eurex')).status, 401);
  assert.equal((await post('?brand=eurex', { authorization: 'Bearer wrong' })).status, 401);
  const on = await post('?brand=eurex', { 'cf-webhook-auth': 'import-token' });
  assert.equal(on.status, 200);
  assert.deepEqual((await on.json()).brands, ['eurex']);
  assert.equal((await get(e, `${E}/ex-en/trade`)).headers.get('x-darksite'), 'on');
  const status = await (await get(e, `${G}/api/darksite`)).json();
  assert.equal(status.brands.eurex.on, true);
  assert.equal(status.brands.eurex.source, 'webhook');
  assert.equal(status.brands.dbg.on, false);
  assert.equal(status.copies.length, 3);
  const off = await post('?brand=eurex&state=off', { authorization: 'Bearer import-token' });
  assert.equal(off.status, 200);
  assert.equal((await get(e, `${E}/ex-en/trade`)).headers.get('x-darksite'), null);
  assert.equal((await post('?brand=nope', { authorization: 'Bearer import-token' })).status, 400);
});
