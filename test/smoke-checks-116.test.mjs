/* order 116: readiness lines for orders 108-114 (dbg-nextjs, page content, the changes cache, press paging) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextjsProblems, rateCost, pageContentProblems, changesCacheVerdict, pressListProblems,
} from '../tools/smoke/checks.mjs';

const SECURE = {
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; script-src 'self' 'sha256-x'; frame-ancestors 'none'",
  'permissions-policy': 'camera=(), microphone=()',
  'strict-transport-security': 'max-age=31557600',
};

test('nextjsProblems: 200, noindex (header or meta) and the security headers', () => {
  assert.deepEqual(nextjsProblems(200, new Headers(SECURE), '<html></html>'), []);
  const noRobots = { ...SECURE };
  delete noRobots['x-robots-tag'];
  assert.deepEqual(nextjsProblems(200, new Headers(noRobots), '<meta name="robots" content="noindex">'), [], 'the meta is enough');
  assert.deepEqual(nextjsProblems(200, new Headers(noRobots), '<html></html>'), ['not noindex']);
  const noCsp = { ...SECURE };
  delete noCsp['content-security-policy'];
  delete noCsp['strict-transport-security'];
  assert.deepEqual(nextjsProblems(200, new Headers(noCsp), ''), ['no frame-ancestors policy', 'no Content-Security-Policy with script-src', 'no Strict-Transport-Security']);
  assert.deepEqual(nextjsProblems(522, new Headers(SECURE), ''), ['HTTP 522']);
});

test('rateCost: the cost from x-rate-limit', () => {
  assert.equal(rateCost('graphql; cost=11; counted'), 11);
  assert.equal(rateCost('graphql; cost=1; exempt'), 1);
  assert.equal(rateCost(null), null);
});

test('pageContentProblems: data, items with a structured form, the cost 11', () => {
  const body = { data: { page: { title: 'T', content: { items: [{ name: 'cards', form: 'items', entries: [{ title: 'A' }] }, { name: null, form: null, entries: [] }] } } } };
  assert.deepEqual(pageContentProblems({ status: 200, body, rate: 'graphql; cost=11; counted' }), []);
  assert.deepEqual(pageContentProblems({ status: 200, body, rate: 'graphql; cost=1; counted' }), ['cost 1, want 11']);
  assert.deepEqual(pageContentProblems({ status: 200, body: { data: { page: { content: { items: [] } } } }, rate: 'graphql; cost=11; counted' }), ['no content items']);
  assert.deepEqual(pageContentProblems({ status: 200, body: { data: { page: { content: { items: [{ form: null, entries: [] }] } } } }, rate: 'graphql; cost=11; counted' }), ['no structured block']);
  assert.deepEqual(pageContentProblems({ status: 400, body: { errors: [{ message: 'nope' }] }, rate: '' }), ['HTTP 400: nope']);
  assert.deepEqual(pageContentProblems({ status: 200, body: { data: { page: null } }, rate: 'graphql; cost=11; counted' }), ['no page']);
});

test('changesCacheVerdict: the second, spaced request answers from the cache; another location is a warning only', () => {
  assert.deepEqual(changesCacheVerdict({ tookMs: 900, colo: 'FRA' }, { tookMs: 31, colo: 'FRA' }), { status: 'OK', detail: 'first 900 ms, second 31 ms (FRA, from the cache)' });
  assert.equal(changesCacheVerdict({ tookMs: 900, colo: 'FRA' }, { tookMs: 1100, colo: 'FRA' }).status, 'FAIL');
  assert.deepEqual(changesCacheVerdict({ tookMs: 900, colo: 'DFW' }, { tookMs: 1100, colo: 'ATL' }), { status: 'WARN', detail: 'second request 1100 ms, but from another Cloudflare location (DFW, then ATL): each keeps its own cache' });
  assert.equal(changesCacheVerdict({ tookMs: 20, colo: 'FRA' }, { tookMs: 25, colo: 'FRA' }).status, 'OK', 'both from the cache');
});

test('pressListProblems: more than 10 items, total and more, showcaseUrl on every item', () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ title: `t${i}`, url: 'https://www.deutsche-boerse.com/x', showcaseUrl: null }));
  assert.deepEqual(pressListProblems({ items, total: 3527, more: true }), []);
  assert.deepEqual(pressListProblems({ items: items.slice(0, 10), total: 3527, more: true }), ['10 items, want more than 10']);
  assert.deepEqual(pressListProblems({ items, total: null, more: false }), ['no total', 'more is not true']);
  assert.deepEqual(pressListProblems({ items: items.map(({ showcaseUrl, ...rest }) => rest), total: 3527, more: true }), ['items without showcaseUrl']);
});
