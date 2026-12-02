/* order 116: the security headers of the static site, written after next build (scripts/headers.mjs) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  inlineScriptHashes, contentSecurityPolicy, headersFile, MAX_LINE,
} from '../lib/headers.mjs';

const sha = (s) => `sha256-${createHash('sha256').update(s).digest('base64')}`;

test('inlineScriptHashes: the inline scripts of a page (not the ones with src), as CSP hashes, once each', () => {
  const html = '<script src="/_next/static/chunks/a.js" async=""></script><script>(self.__next_f=self.__next_f||[]).push([0])</script>'
    + '<script id="_R_">x()</script><script>(self.__next_f=self.__next_f||[]).push([0])</script><style>body{}</style>';
  assert.deepEqual(inlineScriptHashes(html), [sha('(self.__next_f=self.__next_f||[]).push([0])'), sha('x()')]);
  assert.deepEqual(inlineScriptHashes('<p>no scripts</p>'), []);
});

test('contentSecurityPolicy: scripts from the site and the hashed inline scripts only, images from the brand hosts, no framing', () => {
  const csp = contentSecurityPolicy([sha('a'), sha('b')]);
  const directives = Object.fromEntries(csp.split(/;\s*/).filter(Boolean).map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
  assert.deepEqual(directives['default-src'], ["'self'"]);
  // Cloudflare Web Analytics: the zone injects its beacon into the custom domain's pages (order 116)
  assert.deepEqual(directives['script-src'], ["'self'", `'${sha('a')}'`, `'${sha('b')}'`, 'https://static.cloudflareinsights.com']);
  assert.ok(!csp.includes("script-src 'self' 'unsafe-inline'") && !directives['script-src'].includes("'unsafe-eval'"));
  assert.deepEqual(directives['style-src'], ["'self'", "'unsafe-inline'"], 'the inline style and the 404 page\'s style attributes');
  assert.deepEqual(directives['img-src'], ["'self'", 'https://deutsche-boerse.goeslive.today', 'https://eurex.goeslive.today', 'data:']);
  // the search page asks the API from the browser (order 128)
  assert.deepEqual(directives['connect-src'], ["'self'", 'https://deutsche-boerse.goeslive.today', 'https://cloudflareinsights.com'], 'the RSC payloads, /api/search, the beacon\'s reports');
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'self'"]);
  assert.deepEqual(directives['form-action'], ["'self'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
});

test('headersFile: one rule for every path, the brand hosts\' security headers plus the CSP; lines within Cloudflare\'s limit', () => {
  const file = headersFile(contentSecurityPolicy([sha('a')]));
  const lines = file.split('\n');
  assert.ok(lines.includes('/*'));
  ['X-Robots-Tag: noindex, nofollow', 'Strict-Transport-Security: max-age=31557600', 'X-Content-Type-Options: nosniff',
    'Referrer-Policy: strict-origin-when-cross-origin', 'X-Frame-Options: DENY'].forEach((h) => assert.ok(lines.includes(`  ${h}`), h));
  assert.match(file, /\n {2}Permissions-Policy: accelerometer=\(\), camera=\(\), display-capture=\(\), geolocation=\(\), gyroscope=\(\), hid=\(\), idle-detection=\(\), magnetometer=\(\), microphone=\(\), midi=\(\), payment=\(\), screen-wake-lock=\(\), serial=\(\), usb=\(\), xr-spatial-tracking=\(\)\n/);
  assert.match(file, /\n {2}Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-/);
  assert.equal(lines.filter((l) => l.startsWith('/')).length, 1, 'one rule: Cloudflare joins the values of matching rules, so a second CSP would become a second policy');
  assert.ok(lines.every((l) => l.length <= MAX_LINE));
  assert.equal(MAX_LINE, 2000);
  const many = Array.from({ length: 60 }, (_, i) => sha(String(i)));
  assert.throws(() => headersFile(contentSecurityPolicy(many)), /longer than 2000/);
});
