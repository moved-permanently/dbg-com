/* order 100: the publish event feed GET /api/changes and /api/changes.atom, from the admin log */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import {
  isPublicPage, changeEntries, changesQuery, selectChanges, atomFeed, MAX_CHANGES,
} from '../tools/workers/dbg-edge/src/changes.js';

const log = (minute, method, route, path, extra = {}) => ({
  timestamp: Date.parse(`2026-12-01T10:${String(minute).padStart(2, '0')}:00Z`),
  method,
  route,
  path,
  user: 'editor@example.com',
  status: 200,
  ...extra,
});

test('isPublicPage: pages only; sheets, media and the query index exclusions stay out', () => {
  ['/dbg-de', '/dbg-de/investor-relations', '/ex-en/markets', '/', '/dbg-en/media/news-stories/press-releases/x-5789320']
    .forEach((p) => assert.equal(isPublicPage(p), true, p));
  ['/schedule.json', '/darksite.json', '/dbg-de/media_1234abcd.png', '/dbg-de/report.pdf', '/library/blocks/chart',
    '/fragments/teaser', '/drafts/x', '/migration-status/freigaben', '/nav', '/footer', '/dbg-en/nav', '/dbg-de/footer',
    '/dbg-de/demo/ab-test-variante-b', '/darksite', '/dbg-de/darksite', '', null, '/dbg-de/x/../y']
    .forEach((p) => assert.equal(isPublicPage(p), false, String(p)));
});

test('changeEntries: one entry per successful publish or unpublish of a page; nothing personal', () => {
  const entries = [
    log(1, 'POST', 'preview', '/dbg-de/x'),
    log(2, 'POST', 'live', '/dbg-de/x'),
    log(3, 'DELETE', 'live', '/dbg-de/old'),
    log(4, 'POST', 'live', '/dbg-de/denied', { status: 403 }),
    log(5, 'POST', 'live', '/schedule.json'),
    log(6, 'POST', 'live', '/nav'),
    log(7, 'GET', 'live', '/dbg-de/x'),
    log(8, 'POST', 'live', '/*', { paths: ['/dbg-en/a', '/dbg-en/a.json', '/fragments/f'] }),
    log(9, 'POST', 'index', '/dbg-de/x'),
  ];
  assert.deepEqual(changeEntries(entries, 'dbg-com'), [
    {
      brand: 'dbg', action: 'publish', path: '/dbg-de/x', url: 'https://deutsche-boerse.goeslive.today/dbg-de/x', lang: 'de', at: '2026-12-01T10:02:00.000Z',
    },
    {
      brand: 'dbg', action: 'unpublish', path: '/dbg-de/old', url: 'https://deutsche-boerse.goeslive.today/dbg-de/old', lang: 'de', at: '2026-12-01T10:03:00.000Z',
    },
    {
      brand: 'dbg', action: 'publish', path: '/dbg-en/a', url: 'https://deutsche-boerse.goeslive.today/dbg-en/a', lang: 'en', at: '2026-12-01T10:08:00.000Z',
    },
  ]);
  const eurex = changeEntries([log(1, 'POST', 'live', '/'), log(2, 'POST', 'live', '/ex-en/markets')], 'dbg-eurex');
  assert.deepEqual(eurex.map((e) => [e.brand, e.url, e.lang]), [
    ['eurex', 'https://eurex.goeslive.today/', null],
    ['eurex', 'https://eurex.goeslive.today/ex-en/markets', 'en'],
  ]);
  assert.doesNotMatch(JSON.stringify(changeEntries(entries, 'dbg-com')), /@|editor|user/);
});

test('changesQuery: since (ISO, default 24 h, at most 7 days back), brand, lang; bad values are 400', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const q = (s) => changesQuery(new URL(`https://x/api/changes${s}`), now);
  assert.deepEqual(q(''), {
    since: '2026-12-07T12:00:00.000Z', brands: ['dbg', 'eurex'], lang: null, type: 'page', clamped: false,
  });
  assert.deepEqual(q('?since=2026-12-08T10:30:00Z&brand=eurex&lang=en'), {
    since: '2026-12-08T10:30:00.000Z', brands: ['eurex'], lang: 'en', type: 'page', clamped: false,
  });
  assert.deepEqual(q('?since=2026-11-01T00:00:00Z'), {
    since: '2026-12-01T12:00:00.000Z', brands: ['dbg', 'eurex'], lang: null, type: 'page', clamped: true,
  });
  ['?since=yesterday', '?since=2026-12-08', '?brand=xetra', '?lang=fr'].forEach((s) => assert.throws(() => q(s), (e) => e.status === 400, s));
});

test('selectChanges: newer than since, brand and language filters, newest first, at most 200', () => {
  const mk = (i, brand = 'dbg', lang = 'de') => ({
    brand, action: 'publish', path: `/p${i}`, url: `https://h/p${i}`, lang, at: new Date(Date.parse('2026-12-01T00:00:00Z') + i * 1000).toISOString(),
  });
  const list = [mk(1), mk(2, 'eurex', 'en'), mk(3, 'dbg', 'en'), mk(4)];
  assert.deepEqual(selectChanges(list, { since: mk(1).at, brands: ['dbg', 'eurex'], lang: null }).map((e) => e.path), ['/p4', '/p3', '/p2']);
  assert.deepEqual(selectChanges(list, { since: '2026-11-30T00:00:00Z', brands: ['dbg'], lang: 'de' }).map((e) => e.path), ['/p4', '/p1']);
  const many = Array.from({ length: 300 }, (_, i) => mk(i + 1));
  const picked = selectChanges(many, { since: '2026-11-30T00:00:00Z', brands: ['dbg'], lang: null });
  assert.equal(MAX_CHANGES, 200);
  assert.equal(picked.length, 200);
  assert.equal(picked[0].path, '/p300');
  // order 100 fix: the caller learns that the list was cut (truncated)
  assert.equal(selectChanges(many, { since: '2026-11-30T00:00:00Z', brands: ['dbg'], lang: null }, { withTotal: true }).total, 300);
});

test('atomFeed: an Atom 1.0 feed, one entry per change, escaped, nothing personal', () => {
  const entries = [{
    brand: 'dbg', action: 'publish', path: '/dbg-de/a&b', url: 'https://deutsche-boerse.goeslive.today/dbg-de/a&b', lang: 'de', at: '2026-12-01T10:02:00.000Z',
  }];
  const xml = atomFeed(entries, { self: 'https://deutsche-boerse.goeslive.today/api/changes.atom', updated: '2026-12-01T11:00:00.000Z' });
  assert.match(xml, /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/);
  assert.match(xml, /<updated>2026-12-01T10:02:00.000Z<\/updated>/, 'the feed is as new as its newest entry');
  assert.match(xml, /<link rel="self" href="https:\/\/deutsche-boerse.goeslive.today\/api\/changes.atom"\/>/);
  assert.equal((xml.match(/<entry>/g) || []).length, 1);
  assert.match(xml, /<title>Published: \/dbg-de\/a&amp;b<\/title>/);
  assert.match(xml, /<link href="https:\/\/deutsche-boerse.goeslive.today\/dbg-de\/a&amp;b"\/>/);
  assert.match(xml, /<category term="publish"\/>/);
  assert.match(xml, /<author><name>Deutsche Börse Group showcase<\/name><\/author>/, 'Atom needs an author: the showcase, not a person');
  assert.doesNotMatch(xml, /@/);
  assert.match(atomFeed([], { self: 'https://x/api/changes.atom', updated: '2026-12-01T11:00:00.000Z' }), /<updated>2026-12-01T11:00:00.000Z<\/updated>/);
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
function withLog() {
  const calls = [];
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, auth: new Headers(init.headers || {}).get('authorization') });
    if (url.startsWith('https://admin.hlx.page/log/moved-permanently/dbg-com/main')) {
      return Response.json({ entries: [log(2, 'POST', 'live', '/dbg-de/x'), log(3, 'POST', 'preview', '/dbg-de/y'), log(5, 'DELETE', 'live', '/dbg-en/z')] });
    }
    if (url.startsWith('https://admin.hlx.page/log/moved-permanently/dbg-eurex/main')) {
      return Response.json({ entries: [log(4, 'POST', 'live', '/ex-en/markets')] });
    }
    return new Response('', { status: 404 });
  };
  return calls;
}
const env = () => ({ ORIGINS, LOG_KEY_COM: 'key-com', LOG_KEY_EUREX: 'key-eurex' });
const get = (e, path) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`), e, { waitUntil: () => {} });

test('GET /api/changes: both brands from their admin logs (GET, the log keys), newest first, cached 60 s, nothing personal', async (t) => {
  // the route looks at most 7 days back (changesQuery): the log's day of this test is "now" here
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T12:00:00Z') });
  const calls = withLog();
  const res = await get(env(), '/api/changes?since=2026-12-01T10:00:00Z');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /max-age=60/);
  const body = await res.json();
  assert.deepEqual(body.items.map((i) => [i.brand, i.action, i.path]), [
    ['dbg', 'unpublish', '/dbg-en/z'], ['eurex', 'publish', '/ex-en/markets'], ['dbg', 'publish', '/dbg-de/x'],
  ]);
  assert.equal(body.since, '2026-12-01T10:00:00.000Z');
  assert.equal(body.meta.mock, false);
  assert.doesNotMatch(JSON.stringify(body), /@|editor/);
  const logCalls = calls.filter((c) => c.url.startsWith('https://admin.hlx.page/log/'));
  assert.equal(logCalls.length, 2, 'one log read per brand');
  assert.deepEqual(logCalls.map((c) => c.auth).sort(), ['token key-com', 'token key-eurex']);
  logCalls.forEach((c) => assert.match(c.url, /[?&]from=2026-12-01T10%3A00%3A00\.000Z&to=/));
  // the answer matches the schema the OpenAPI description gives for it (strict)
  const schema = OPENAPI.components.schemas.Changes;
  assert.deepEqual(Object.keys(body).sort(), [...schema.required].sort());
  const itemSchema = OPENAPI.components.schemas.Change;
  body.items.forEach((i) => assert.deepEqual(Object.keys(i).sort(), Object.keys(itemSchema.properties).sort()));
  const dbgOnly = await (await get(env(), '/api/changes?since=2026-12-01T10:00:00Z&brand=dbg&lang=de')).json();
  assert.deepEqual(dbgOnly.items.map((i) => i.path), ['/dbg-de/x']);
});

test('GET /api/changes.atom: the same changes as Atom; 400 for bad filters; 503 without the log keys', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T12:00:00Z') });
  withLog();
  const atom = await get(env(), '/api/changes.atom?since=2026-12-01T10:00:00Z');
  assert.equal(atom.status, 200);
  assert.match(atom.headers.get('content-type'), /application\/atom\+xml/);
  assert.match(atom.headers.get('cache-control'), /max-age=60/);
  const xml = await atom.text();
  assert.equal((xml.match(/<entry>/g) || []).length, 3);
  assert.doesNotMatch(xml, /@|editor/);
  assert.equal((await get(env(), '/api/changes?since=nope')).status, 400);
  assert.equal((await get({ ORIGINS }, '/api/changes')).status, 503);
});
