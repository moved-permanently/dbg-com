import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { securityHeaders, httpsRedirect, PERMISSIONS } from '../tools/workers/dbg-edge/src/security.js';

const ORIGIN = 'main--dbg-com--moved-permanently.aem.live';
const EDS_CSP = "script-src 'nonce-abc' 'strict-dynamic' 'unsafe-inline' http: https:; base-uri 'self'; object-src 'none'";
const add = (contentType, extra = {}) => Object.fromEntries(securityHeaders(
  { origin: ORIGIN },
  new Headers({ 'content-type': contentType, ...extra }),
).map(([k, v]) => [k, v]));

test('every answer gets nosniff; JSON, images and scripts nothing else', () => {
  ['application/json; charset=utf-8', 'image/webp', 'text/javascript', 'application/rss+xml'].forEach((type) => {
    assert.deepEqual(add(type), { 'x-content-type-options': 'nosniff' }, type);
  });
  assert.deepEqual(add('application/json', { 'x-content-type-options': 'nosniff' }), {}, 'never twice');
});

test('HTML answers: referrer policy, clickjacking protection and the permissions policy', () => {
  const h = add('text/html; charset=utf-8', { 'content-security-policy': EDS_CSP });
  assert.equal(h['x-content-type-options'], 'nosniff');
  assert.equal(h['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.equal(h['x-frame-options'], 'SAMEORIGIN');
  assert.equal(
    h['content-security-policy'],
    "frame-ancestors 'self' https://main--dbg-com--moved-permanently.aem.page https://main--dbg-com--moved-permanently.aem.live",
    'an extra policy (appended, the Edge Delivery one stays); the site\'s own previews may frame it (page archive block)',
  );
  assert.equal(h['permissions-policy'], PERMISSIONS);
  ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()', 'usb=()'].forEach((f) => assert.ok(PERMISSIONS.includes(f), f));
  ['fullscreen', 'autoplay', 'clipboard-write', 'encrypted-media', 'picture-in-picture'].forEach((f) => assert.ok(!PERMISSIONS.includes(f), `${f} stays allowed (videos, embeds, copy button)`));
});

test('what the answer already says is kept, never replaced', () => {
  const h = add('text/html', {
    'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'permissions-policy': 'camera=()', 'content-security-policy': "frame-ancestors 'none'",
  });
  assert.deepEqual(h, { 'x-content-type-options': 'nosniff' });
  assert.equal(add('text/html')['content-security-policy'].startsWith("frame-ancestors 'self'"), true, 'no CSP yet: the frame policy alone');
});

test('without a known origin only the own host may frame', () => {
  const h = Object.fromEntries(securityHeaders({ origin: null }, new Headers({ 'content-type': 'text/html' })));
  assert.equal(h['content-security-policy'], "frame-ancestors 'self'");
});

test('httpsRedirect: plain HTTP goes to HTTPS on the same host, path and query kept', () => {
  assert.equal(httpsRedirect(new URL('http://deutsche-boerse.goeslive.today/dbg-de?x=1')), 'https://deutsche-boerse.goeslive.today/dbg-de?x=1');
  assert.equal(httpsRedirect(new URL('http://eurex.goeslive.today/')), 'https://eurex.goeslive.today/');
  assert.equal(httpsRedirect(new URL('https://eurex.goeslive.today/')), null);
});

const env = {
  ORIGINS: `deutsche-boerse.goeslive.today=${ORIGIN},eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live`,
};

test('the Worker: pages from the origin get the headers, the Edge Delivery CSP stays; APIs get nosniff', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html><main></main></html>', {
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': EDS_CSP, 'strict-transport-security': 'max-age=31557600' },
  });
  try {
    const page = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/dbg-de'), env, { waitUntil() {} });
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(page.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(page.headers.get('content-security-policy').startsWith(EDS_CSP), 'the nonce policy first, unchanged');
    assert.ok(page.headers.get('content-security-policy').includes(", frame-ancestors 'self'"), 'a second policy');
    assert.equal(page.headers.get('strict-transport-security'), 'max-age=31557600', 'HSTS as Edge Delivery sends it');
    const eurex = await worker.fetch(new Request('https://eurex.goeslive.today/ex-en'), env, { waitUntil() {} });
    assert.match(eurex.headers.get('content-security-policy'), /frame-ancestors 'self' https:\/\/main--dbg-eurex--moved-permanently\.aem\.page/);
  } finally {
    globalThis.fetch = realFetch;
  }
  const apiAnswer = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/nothing'), env, { waitUntil() {} });
  assert.equal(apiAnswer.status, 404);
  assert.equal(apiAnswer.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(apiAnswer.headers.get('x-frame-options'), null);
});

test('the Worker: plain HTTP is redirected to HTTPS on the same host, not to the origin', async () => {
  const res = await worker.fetch(new Request('http://deutsche-boerse.goeslive.today/dbg-de?q=1'), env, { waitUntil() {} });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://deutsche-boerse.goeslive.today/dbg-de?q=1');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});
