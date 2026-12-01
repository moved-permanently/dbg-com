import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  quoteFreshness, rssCheck, forcedVariant, noindex, summarize, formatLine,
} from '../tools/smoke/checks.mjs';

const at = (iso) => new Date(iso);

test('quoteFreshness: during Eurex trading hours a 15-min delayed quote is fresh, an hour old one stale', () => {
  // Tuesday 1 Dec 2026, 10:00 in Frankfurt (09:00 UTC)
  const now = at('2026-12-01T09:00:00Z');
  assert.equal(quoteFreshness('2026-12-01T08:44:00Z', now).status, 'fresh');
  assert.equal(quoteFreshness('2026-12-01T08:44:00Z', now).open, true);
  assert.equal(quoteFreshness('2026-12-01T07:50:00Z', now).status, 'stale');
  assert.equal(quoteFreshness(null, now).status, 'missing');
  assert.equal(quoteFreshness('not a time', now).status, 'missing');
});

test('quoteFreshness: outside trading hours the last quote of the session counts (closed)', () => {
  // Tuesday 23:30 Frankfurt: trading ended at 22:00 (21:00 UTC)
  const evening = at('2026-12-01T22:30:00Z');
  const closed = quoteFreshness('2026-12-01T20:59:00Z', evening);
  assert.equal(closed.status, 'closed');
  assert.equal(closed.open, false);
  assert.equal(quoteFreshness('2026-11-30T20:59:00Z', evening).status, 'stale', 'from the day before');
  // Saturday: the last session was Friday until 22:00
  const saturday = at('2026-12-05T12:00:00Z');
  assert.equal(quoteFreshness('2026-12-04T20:58:00Z', saturday).status, 'closed');
  assert.equal(quoteFreshness('2026-12-03T20:58:00Z', saturday).status, 'stale');
  // Monday 00:30 Frankfurt, before the 01:10 open: Friday's close still counts
  assert.equal(quoteFreshness('2026-12-04T20:58:00Z', at('2026-12-06T23:30:00Z')).status, 'closed');
});

test('quoteFreshness: Eurex holidays (24, 25, 31 Dec) have no session', () => {
  // Friday 25 Dec 2026 noon: the last session was Wednesday 23 Dec (24 Dec is a holiday)
  const christmas = at('2026-12-25T11:00:00Z');
  const r = quoteFreshness('2026-12-23T20:59:00Z', christmas);
  assert.equal(r.open, false);
  assert.equal(r.status, 'closed');
  // summer time: 22:00 Frankfurt is 20:00 UTC
  assert.equal(quoteFreshness('2027-06-01T19:59:00Z', at('2027-06-01T21:00:00Z')).status, 'closed');
  assert.equal(quoteFreshness('2027-06-01T09:50:00Z', at('2027-06-01T10:00:00Z')).status, 'fresh');
});

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>News</title><link>https://x.test/</link><description>d</description>
<item><title>A &amp; B</title><link>https://x.test/a</link><pubDate>Mon, 30 Nov 2026 17:00:00 GMT</pubDate></item>
<item><title><![CDATA[C < D]]></title><guid>https://x.test/c</guid><pubDate>Mon, 30 Nov 2026 23:00:00 +0100</pubDate></item>
</channel></rss>`;

test('rssCheck: a valid RSS 2.0 feed with items', () => {
  const r = rssCheck(RSS);
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(r.items, 2);
});

test('rssCheck: broken XML, a missing channel title, items without link and a bad date are named', () => {
  assert.equal(rssCheck('<rss version="2.0"><channel><title>x</title></rss>').ok, false, 'unclosed channel');
  assert.match(rssCheck('<rss version="2.0"><channel><title>a & b</title></channel></rss>').problems.join(), /entity|&/);
  assert.match(rssCheck('<rss version="2.0"><channel><link>l</link></channel></rss>').problems.join(), /title/);
  const noLink = rssCheck('<rss version="2.0"><channel><title>t</title><link>l</link><item><title>x</title></item></channel></rss>');
  assert.match(noLink.problems.join(), /link/);
  const badDate = rssCheck('<rss version="2.0"><channel><title>t</title><link>l</link><item><title>x</title><link>l</link><pubDate>yesterday</pubDate></item></channel></rss>');
  assert.match(badDate.problems.join(), /pubDate/);
  assert.equal(rssCheck('<html><body>Fehler</body></html>').ok, false);
  assert.equal(rssCheck('').ok, false);
});

const AB = { experiment: 'AB-Test Lead-Teaser', 'experiment-variants': '/dbg-de/demo/ab-test-variante-b', 'experiment-split': '50' };
const AUD = {
  'audience-wiederkehrend': '/dbg-de/demo/zielgruppen-variante-wiederkehrend',
  'audience-smartphone': 'https://deutsche-boerse.goeslive.today/dbg-de/demo/zielgruppen-variante-smartphone',
};

test('forcedVariant: the variant document the experimentation plugin shows for ?experiment and ?audience', () => {
  assert.deepEqual(forcedVariant(AB, '?experiment=ab-test-lead-teaser/challenger-1'),
    { kind: 'experiment', id: 'ab-test-lead-teaser', name: 'challenger-1', path: '/dbg-de/demo/ab-test-variante-b' });
  assert.deepEqual(forcedVariant(AB, '?experiment=ab-test-lead-teaser/control'),
    { kind: 'experiment', id: 'ab-test-lead-teaser', name: 'control', path: null });
  assert.equal(forcedVariant(AB, '?experiment=other-test/challenger-1').error, 'no such experiment');
  assert.equal(forcedVariant(AB, '?experiment=ab-test-lead-teaser/challenger-2').error, 'no such variant');
  assert.deepEqual(forcedVariant(AUD, '?audience=smartphone'),
    { kind: 'audience', id: 'smartphone', name: 'smartphone', path: '/dbg-de/demo/zielgruppen-variante-smartphone' });
  assert.deepEqual(forcedVariant(AUD, '?audience=Wiederkehrend'),
    { kind: 'audience', id: 'wiederkehrend', name: 'wiederkehrend', path: '/dbg-de/demo/zielgruppen-variante-wiederkehrend' });
  assert.equal(forcedVariant(AUD, '?audience=erstbesuch').path, null, 'an audience without a variant shows the page itself');
  assert.equal(forcedVariant(AB, '').kind, null);
});

test('noindex: from the X-Robots-Tag header or the robots meta tag', () => {
  assert.equal(noindex(new Headers({ 'x-robots-tag': 'noindex, nofollow' }), ''), true);
  assert.equal(noindex(new Headers(), '<head><meta name="robots" content="noindex, nofollow"></head>'), true);
  assert.equal(noindex(new Headers(), '<head><meta content="NOINDEX" name="robots"></head>'), true);
  assert.equal(noindex(new Headers({ 'x-robots-tag': 'all' }), '<meta name="robots" content="index">'), false);
});

test('summarize and formatLine: one line per check, exit code 1 on any FAIL', () => {
  const results = [
    { status: 'OK', name: 'Group DE home', ms: 212, detail: '200' },
    { status: 'WARN', name: 'FGBL quotes', ms: 95, detail: 'stale: 61 min old' },
  ];
  assert.equal(formatLine(results[0]), 'OK    Group DE home  (212 ms)  200');
  assert.deepEqual(summarize(results), { ok: 1, warn: 1, fail: 0, total: 2, exitCode: 0 });
  assert.equal(summarize([...results, { status: 'FAIL', name: 'x', ms: 1 }]).exitCode, 1);
});

/* order 43 */
test('securityProblems: what an HTML answer lacks of the headers order 37 added', async () => {
  const { securityProblems } = await import('../tools/smoke/checks.mjs');
  const good = new Headers({
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
    'content-security-policy': "script-src 'nonce-x' 'strict-dynamic', frame-ancestors 'self' https://main--dbg-com--moved-permanently.aem.page",
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  });
  assert.deepEqual(securityProblems(good), []);
  assert.deepEqual(securityProblems(new Headers({ 'content-security-policy': "script-src 'none'" })),
    ['no X-Content-Type-Options: nosniff', 'no Referrer-Policy', 'no X-Frame-Options', 'no frame-ancestors policy', 'no Permissions-Policy (camera=())']);
  assert.deepEqual(securityProblems(new Headers({ ...Object.fromEntries(good), 'x-frame-options': 'ALLOWALL' })), ['X-Frame-Options is ALLOWALL']);
});

test('httpsRedirectOk: 301 or 308 to https on the same host, path and query kept', async () => {
  const { httpsRedirectOk } = await import('../tools/smoke/checks.mjs');
  const from = 'http://eurex.goeslive.today/ex-en/markets?x=1&y=2';
  assert.equal(httpsRedirectOk(from, 301, 'https://eurex.goeslive.today/ex-en/markets?x=1&y=2'), true);
  assert.equal(httpsRedirectOk(from, 308, 'https://eurex.goeslive.today/ex-en/markets?x=1&y=2'), true);
  assert.equal(httpsRedirectOk(from, 301, 'https://main--dbg-eurex--moved-permanently.aem.live/ex-en/markets?x=1&y=2'), false, 'another host');
  assert.equal(httpsRedirectOk(from, 301, 'https://eurex.goeslive.today/ex-en/markets'), false, 'query lost');
  assert.equal(httpsRedirectOk(from, 200, null), false);
});

test('rssChannel: title and language of a feed, and whether the title is German', async () => {
  const { rssChannel, germanTitle } = await import('../tools/smoke/checks.mjs');
  const xml = '<rss version="2.0"><channel><title>Eurex-Rundschreiben, Pressemitteilungen der Deutsche Börse</title><link>l</link><language>de-DE</language><item><title>Item</title></item></channel></rss>';
  assert.deepEqual(rssChannel(xml), { title: 'Eurex-Rundschreiben, Pressemitteilungen der Deutsche Börse', language: 'de-DE' });
  assert.deepEqual(rssChannel('<rss><channel><title>x &amp; y</title></channel></rss>'), { title: 'x & y', language: null });
  assert.equal(germanTitle('Eurex-Rundschreiben, Pressemitteilungen der Deutsche Börse, Importe aus dem Demo-Feed'), true);
  assert.equal(germanTitle('Eurex circulars, Deutsche Börse press releases, Demo feed imports'), false);
  assert.equal(germanTitle('Pressemitteilungen der Deutsche Börse, Demo feed imports'), false, 'a part still in English');
});

test('duplicateValidFrom: versions that share a validFrom', async () => {
  const { duplicateValidFrom } = await import('../tools/smoke/checks.mjs');
  assert.deepEqual(duplicateValidFrom([{ validFrom: 'a' }, { validFrom: 'b' }, { validFrom: 'c' }]), []);
  assert.deepEqual(duplicateValidFrom([{ validFrom: 'a' }, { validFrom: 'a' }, { validFrom: 'b' }, { validFrom: 'a' }]), ['a']);
});

test('productSearchBand and blockCount: the Eurex band under the stage and the chart blocks, from the served HTML', async () => {
  const { productSearchBand, blockCount } = await import('../tools/smoke/checks.mjs');
  const html = '<main><div class="stage"></div><div class="aside-first"><div class="career-search"><div><div><a href="/ex-en/markets/productsearch?q=">Search Product | Product ID</a></div></div></div><div class="teaser background"></div></div>'
    + '<div><div class="chart column-line"></div><div class="chart column-line"></div><div class="chart pie"></div></div></main>';
  assert.deepEqual(productSearchBand(html), { label: 'Search Product | Product ID', href: '/ex-en/markets/productsearch?q=' });
  assert.equal(productSearchBand('<main><div class="career-search"><a href="/ex-en/markets/productsearch?q=">x</a></div></main>'), null, 'not in an aside-first section');
  assert.equal(blockCount(html, 'chart', 'column-line'), 2);
  assert.equal(blockCount(html, 'chart'), 3);
  assert.equal(blockCount(html, 'cards'), 0);
});

test('newsFeedUrl: the feed a news page links, from its news-feed block and language', async () => {
  const { newsFeedUrl } = await import('../tools/smoke/checks.mjs');
  const de = '<main><div class="news-feed"><div><div>source</div><div>dbg-press</div></div><div><div>limit</div><div>5</div></div></div></main>';
  assert.equal(newsFeedUrl(de, '/dbg-de/media'), '/api/news.rss?source=dbg-press&lang=de');
  assert.equal(newsFeedUrl('<main><div class="news-feed"></div></main>', '/dbg-en/media'), '/api/news.rss?source=all&lang=en');
  assert.equal(newsFeedUrl('<main><p>no block</p></main>', '/dbg-de/media'), null);
});

test('viaCount: change log entries with a given origin', async () => {
  const { viaCount } = await import('../tools/smoke/checks.mjs');
  assert.equal(viaCount([{ via: 'schedule' }, { user: 'x' }, { via: 'schedule' }, { via: 'import' }], 'schedule'), 2);
  assert.equal(viaCount(undefined, 'schedule'), 0);
});

/* order 104 */
test('statusProblems: fails when the probes stopped, warns before the first run and for checks that are down', async () => {
  const { statusProblems } = await import('../tools/smoke/checks.mjs');
  const check = (id, up) => ({ id, name: `Check ${id}`, up });
  const ok = { fresh: true, checkedAt: '2026-12-01T20:15:00.000Z', checks: [check('a', true), check('b', true)] };
  assert.deepEqual(statusProblems(200, ok), { fail: [], warn: [] });
  assert.deepEqual(statusProblems(503, { error: 'unavailable' }), { fail: ['HTTP 503 unavailable'], warn: [] });
  assert.deepEqual(statusProblems(200, { ...ok, checks: [] }), { fail: ['no checks'], warn: [] });
  assert.deepEqual(statusProblems(200, { ...ok, fresh: false }), { fail: ['no probe run since 2026-12-01T20:15:00.000Z (they run every 5 minutes)'], warn: [] });
  assert.deepEqual(statusProblems(200, { ...ok, fresh: false, checkedAt: null }), { fail: [], warn: ['no probe run yet (the first one within 5 minutes of a deploy)'] });
  assert.deepEqual(statusProblems(200, { ...ok, checks: [check('a', true), check('b', false), check('c', null)] }), { fail: [], warn: ['down now: Check b'] });
});

/* order 100 */
test('changesProblems: the publish event feed answers with its own fields only, nothing personal', async () => {
  const { changesProblems } = await import('../tools/smoke/checks.mjs');
  const item = {
    brand: 'dbg', action: 'publish', path: '/dbg-de', url: 'https://deutsche-boerse.goeslive.today/dbg-de', lang: 'de', at: '2026-12-01T10:00:00.000Z',
  };
  const body = { since: '2026-11-24T10:00:00.000Z', truncated: false, items: [item], meta: {} };
  assert.deepEqual(changesProblems(200, body), []);
  assert.deepEqual(changesProblems(200, { ...body, items: [] }), [], 'no changes is fine');
  assert.deepEqual(changesProblems(503, { error: 'unavailable' }), ['HTTP 503 unavailable']);
  assert.deepEqual(changesProblems(200, { ...body, items: [{ ...item, user: 'x' }] }), ['unexpected field user']);
  assert.deepEqual(changesProblems(200, { ...body, items: [{ ...item, path: '/a@b' }] }), ['an e-mail-like text in the feed']);
  assert.deepEqual(changesProblems(200, { since: 's' }), ['no items list']);
});

/* order 99 */
test('openapiProblems: /api/openapi.json answers, parses and describes the public API', async () => {
  const { openapiProblems } = await import('../tools/smoke/checks.mjs');
  const spec = JSON.stringify({ openapi: '3.1.0', info: { title: 't', version: '1' }, paths: { '/api/news': {}, '/api/graphql': {}, '/api/instruments/search': {} } });
  assert.deepEqual(openapiProblems(200, spec), []);
  assert.deepEqual(openapiProblems(404, '{}'), ['HTTP 404']);
  assert.deepEqual(openapiProblems(200, 'not json'), ['not JSON']);
  assert.deepEqual(openapiProblems(200, JSON.stringify({ openapi: '3.0.3', paths: {} })), ['openapi 3.0.3, want 3.1.x', 'no /api/news', 'no /api/graphql', 'no /api/instruments/search']);
});

/* order 96 */
test('notLimited: one request per API group answers 200, none 429', async () => {
  const { notLimited } = await import('../tools/smoke/checks.mjs');
  assert.deepEqual(notLimited([{ group: 'graphql', status: 200 }, { group: 'news', status: 200 }]), []);
  assert.deepEqual(notLimited([{ group: 'graphql', status: 429 }, { group: 'search', status: 503 }, { group: 'news', status: 200 }]), [
    'graphql: 429 (rate-limited)', 'search: 503',
  ]);
  assert.deepEqual(notLimited([]), ['no requests']);
});

/* order 95 */
test('graphqlProblems: a small query answers with data, a mutation is refused', async () => {
  const { graphqlProblems } = await import('../tools/smoke/checks.mjs');
  const good = { status: 200, body: { data: { pages: { total: 210 } } } };
  const refused = { status: 400, body: { errors: [{ message: 'The endpoint is read-only: mutation is not supported, only queries' }] } };
  assert.deepEqual(graphqlProblems(good, refused), []);
  assert.deepEqual(graphqlProblems({ status: 200, body: { data: { pages: null }, errors: [{ message: 'the route answered 502' }] } }, refused), ['query: the route answered 502']);
  assert.deepEqual(graphqlProblems({ status: 503, body: null }, refused), ['query: HTTP 503']);
  assert.deepEqual(graphqlProblems({ status: 200, body: { data: { pages: { total: 0 } } } }, refused), ['query: no pages']);
  assert.deepEqual(graphqlProblems(good, { status: 200, body: { data: { pages: { total: 1 } } } }), ['mutation: not refused (HTTP 200)']);
  assert.deepEqual(graphqlProblems(good, { status: 400, body: { errors: [{ message: 'Syntax Error' }] } }), ['mutation: refused, but not as read-only (Syntax Error)']);
});

test('oldPending: pending requests asked for more than 24 hours ago, oldest first', async () => {
  const { oldPending } = await import('../tools/smoke/checks.mjs');
  const now = Date.parse('2026-12-02T08:00:00Z');
  const items = [
    { id: 2, path: '/dbg-de/demo/vier-augen-zeitplan', status: 'pending', requestedAt: '2026-12-01T16:10:00Z' },
    { id: 1, path: '/dbg-de/demo/geplante-veroeffentlichung', status: 'pending', requestedAt: '2026-11-30T21:00:00Z' },
    { id: 3, path: '/dbg-de/x', status: 'rejected', requestedAt: '2026-11-29T10:00:00Z' },
    { id: 4, path: '/dbg-de/y', status: 'pending', requestedAt: '2026-11-30T07:59:00Z' },
    { id: 5, path: '/dbg-de/z', status: 'pending', requestedAt: null },
  ];
  assert.deepEqual(oldPending(items, now), [
    '/dbg-de/y (request 4, asked 30.11.2026)',
    '/dbg-de/demo/geplante-veroeffentlichung (request 1, asked 30.11.2026)',
  ]);
  assert.deepEqual(oldPending(items, now, 12), [
    '/dbg-de/y (request 4, asked 30.11.2026)',
    '/dbg-de/demo/geplante-veroeffentlichung (request 1, asked 30.11.2026)',
    '/dbg-de/demo/vier-augen-zeitplan (request 2, asked 01.12.2026)',
  ]);
  assert.deepEqual(oldPending(undefined, now), []);
});

/* order 92 */
test('unprovableRequests: pending schedule requests whose requester the admin log cannot name', async () => {
  const { unprovableRequests } = await import('../tools/smoke/checks.mjs');
  const items = [
    { id: 7, path: '/dbg-de/a', status: 'pending', fromSheet: true, requesterMissing: true },
    { id: 8, path: '/dbg-de/b', status: 'pending', fromSheet: true, requesterMissing: false },
    { id: 9, path: '/dbg-de/c', status: 'rejected', fromSheet: true, requesterMissing: true },
    { id: 10, path: '/dbg-de/d', status: 'pending' },
  ];
  assert.deepEqual(unprovableRequests(items), ['/dbg-de/a (request 7)']);
  assert.deepEqual(unprovableRequests(undefined), []);
});

/* order 49 */
test('servedLang: the page language the browser will set, from the served HTML and the path', async () => {
  const { servedLang } = await import('../tools/smoke/checks.mjs');
  assert.equal(servedLang('<html><head><title>x</title></head></html>', '/dbg-en/market-data', 'deutsche-boerse.goeslive.today'), 'en');
  assert.equal(servedLang('<html><head></head></html>', '/dbg-de/marktdaten', 'deutsche-boerse.goeslive.today'), 'de');
  assert.equal(servedLang('<html><head><meta name="lang" content="en-GB"></head></html>', '/dbg-de/x', 'deutsche-boerse.goeslive.today'), 'en-GB', 'a lang metadata value wins');
});

test('navLinkFor: where a nav link with a given text points', async () => {
  const { navLinkFor } = await import('../tools/smoke/checks.mjs');
  const nav = '<ul><li><a href="/dbg-en/search?q=">Find trust in markets.</a></li><li><a href="/dbg-en/product-search?q=">Name/ISIN/WKN</a></li></ul>';
  assert.equal(navLinkFor(nav, 'Name/ISIN/WKN'), '/dbg-en/product-search');
  assert.equal(navLinkFor(nav.replace('/dbg-en/product-search', 'https://deutsche-boerse.goeslive.today/dbg-de/produktsuche'), 'Name/ISIN/WKN'), '/dbg-de/produktsuche');
  assert.equal(navLinkFor(nav, 'Nope'), null);
});

test('missingPairs: language map pairs that are not there', async () => {
  const { missingPairs } = await import('../tools/smoke/checks.mjs');
  const sheet = { data: [{ de: '/dbg-de/produktsuche', en: '/dbg-en/product-search' }, { de: '/dbg-de/marktdaten', en: '/dbg-en/markets' }] };
  assert.deepEqual(missingPairs(sheet, [['/dbg-de/produktsuche', '/dbg-en/product-search'], ['/dbg-de/marktdaten', '/dbg-en/market-data']]),
    ['/dbg-de/marktdaten = /dbg-en/market-data']);
  assert.deepEqual(missingPairs(undefined, [['/a', '/b']]), ['/a = /b']);
});

test('hasUkFormatter: the served source-line code writes English dates in UK style', async () => {
  const { hasUkFormatter } = await import('../tools/smoke/checks.mjs');
  const live = "export function formatAsOf(iso, locale) { return new Intl.DateTimeFormat('en-GB', { ...UK, timeZone }).format(d); } const UK = { hourCycle: 'h23' };";
  assert.equal(hasUkFormatter(live), true);
  assert.equal(hasUkFormatter("toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })"), false);
});
