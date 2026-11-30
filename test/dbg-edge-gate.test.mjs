import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import {
  safeReturn, signSession, verifySession, newTabLinks,
} from '../tools/workers/dbg-edge/src/gate.js';

const ADOBE = 'EE9332B3547CC74E0A4C98A1@AdobeOrg';
const CASHUB = '138A07885EE042D20A495CFA@AdobeOrg';
const base = {
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
};
const env = {
  ...base,
  IMS_CLIENT_ID: 'dbg-gate-client',
  IMS_CLIENT_SECRET: 'not-a-real-secret',
  GATE_COOKIE_KEY: 'test-cookie-key',
  GATE_ALLOWED_ORGS: `${ADOBE},${CASHUB}`,
};

function withFetch(respond) {
  const calls = [];
  globalThis.fetch = async (req, init) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push({ url, req, init });
    return respond(url, req, init);
  };
  return calls;
}

const session = (exp = Math.floor(Date.now() / 1000) + 600) => signSession({ user: 'a@adobe.com', orgs: [ADOBE], exp }, env.GATE_COOKIE_KEY);

test('a gated page without a session goes to the sign-in, without an origin call', async () => {
  const calls = withFetch(() => new Response('x'));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/migration-status/psi-scores'), env);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/_dbg-auth/login?return=%2Fmigration-status%2Fpsi-scores');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(calls.length, 0);
});

test('the Eurex host sends status pages to the group host, where they live', async () => {
  const calls = withFetch(() => new Response('x'));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/migration-status/tech-guide?x=1'), env);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://deutsche-boerse.goeslive.today/migration-status/tech-guide?x=1');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(calls.length, 0);
});

test('every variant of the gated path is gated, on both brand hosts', async () => {
  const calls = withFetch(() => new Response('x'));
  for (const url of [
    'https://deutsche-boerse.goeslive.today/migration-status',
    'https://deutsche-boerse.goeslive.today/migration-status.plain.html',
    'https://deutsche-boerse.goeslive.today/migration-status.md',
    'https://eurex.goeslive.today/migration-status/tech-guide',
  ]) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await worker.fetch(new Request(url), env)).status, 302, url);
  }
  assert.equal(calls.length, 0);
});

test('without its secrets the gate refuses (503) instead of serving the page', async () => {
  const calls = withFetch(() => new Response('x'));
  const res = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/migration-status'), base);
  assert.equal(res.status, 503);
  assert.equal((await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/_dbg-auth/login'), base)).status, 503);
  assert.equal(calls.length, 0);
});

test('with a valid session the page comes from the brand origin, private, links in main open a new tab', async () => {
  const html = '<html><body><header><a href="/x">x</a></header><main><a href="/a">a</a><a href="#top">t</a></main></body></html>';
  const calls = withFetch(() => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'max-age=7200' } }));
  const req = new Request('https://deutsche-boerse.goeslive.today/migration-status', { headers: { cookie: `other=1; dbg_gate=${await session()}` } });
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://main--dbg-com--moved-permanently.aem.live/migration-status');
  assert.equal(calls[0].req.headers.get('cookie'), null);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('vary'), 'cookie');
  const body = await res.text();
  assert.match(body, /<main><a href="\/a" target="_blank" rel="noopener">a<\/a><a href="#top">t<\/a><\/main>/);
  assert.match(body, /<header><a href="\/x">x<\/a><\/header>/);
});

test('an expired or forged session is sent to the sign-in again', async () => {
  withFetch(() => new Response('x'));
  const expired = await session(Math.floor(Date.now() / 1000) - 5);
  // another payload under a valid session's signature (changing the last base64 character of the
  // signature can hit padding bits only, so that is no forgery)
  const [, sig] = (await session()).split('.');
  const [otherBody] = (await signSession({ user: 'x@evil.example', orgs: [ADOBE], exp: Math.floor(Date.now() / 1000) + 600 }, 'wrong-key')).split('.');
  const forged = `${otherBody}.${sig}`;
  for (const value of [expired, forged]) {
    const req = new Request('https://deutsche-boerse.goeslive.today/migration-status', { headers: { cookie: `dbg_gate=${value}` } });
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await worker.fetch(req, env)).status, 302);
  }
});

test('login goes to IMS with the callback on the host the visitor sees', async () => {
  withFetch(() => new Response('x'));
  const res = await worker.fetch(new Request('https://eurex.goeslive.today/_dbg-auth/login?return=/migration-status/x'), env);
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get('location'));
  assert.equal(to.origin + to.pathname, 'https://ims-na1.adobelogin.com/ims/authorize/v2');
  assert.equal(to.searchParams.get('client_id'), 'dbg-gate-client');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://eurex.goeslive.today/_dbg-auth/callback');
  assert.equal(to.searchParams.get('scope'), 'openid,AdobeID,read_organizations');
  assert.match(res.headers.get('set-cookie'), /^dbg_gate_state=[^;]+; Path=\/_dbg-auth;.*HttpOnly/);
});

test('return targets stay on the gated path (no open redirect)', () => {
  assert.equal(safeReturn('/migration-status/psi-scores'), '/migration-status/psi-scores');
  assert.equal(safeReturn('//evil.example/migration-status'), '/migration-status');
  assert.equal(safeReturn('https://evil.example/'), '/migration-status');
  assert.equal(safeReturn('/dbg-de'), '/migration-status');
});

async function callback(orgs, claims = { email: 'm@adobe.com', sub: 's1' }, profile = null) {
  withFetch((url) => {
    if (url.endsWith('/ims/token/v3')) {
      const idToken = `x.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.y`;
      return Response.json({ access_token: 'at', id_token: idToken });
    }
    if (url.endsWith('/ims/organizations/v5')) return Response.json(orgs);
    if (url.endsWith('/ims/profile/v1') && profile) return profile();
    return new Response('unexpected', { status: 500 });
  });
  const login = await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/_dbg-auth/login?return=/migration-status/tech-guide'), env);
  const stateCookie = login.headers.get('set-cookie').split(';')[0];
  const state = new URL(login.headers.get('location')).searchParams.get('state');
  return worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/_dbg-auth/callback?code=c1&state=${state}`, { headers: { cookie: stateCookie } }), env);
}

test('a member of an allowed org gets a session and goes back to the page', async () => {
  const res = await callback([{ orgRef: { ident: '138A07885EE042D20A495CFA', authSrc: 'AdobeOrg' }, orgName: 'CAS Hub' }]);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/migration-status/tech-guide');
  assert.match(res.headers.get('set-cookie'), /dbg_gate=[^;]+; Path=\/; Max-Age=28800; Secure; HttpOnly; SameSite=Lax/);
});

test('without an email in the id token the session takes the email from the IMS profile', async () => {
  const res = await callback(
    [{ orgRef: { ident: '138A07885EE042D20A495CFA', authSrc: 'AdobeOrg' }, orgName: 'CAS Hub' }],
    { sub: 'D3CB81D36A4B8B910A495EFE@ab2d481d62dcbd88495c61.e' },
    () => Response.json({ email: 'Editor@Adobe.com', userId: 'D3CB81D36A4B8B910A495EFE@ab2d481d62dcbd88495c61.e' }),
  );
  assert.equal(res.status, 302);
  const value = res.headers.get('set-cookie').split(';')[0].slice('dbg_gate='.length);
  const sessionData = await verifySession(value, env.GATE_COOKIE_KEY);
  assert.equal(sessionData.user, 'editor@adobe.com');
  assert.equal(sessionData.sub, 'D3CB81D36A4B8B910A495EFE@ab2d481d62dcbd88495c61.e');
});

test('when the IMS profile fails the sign-in still works with the account id', async () => {
  const res = await callback(
    [{ orgRef: { ident: '138A07885EE042D20A495CFA', authSrc: 'AdobeOrg' }, orgName: 'CAS Hub' }],
    { sub: 's9@AdobeID' },
    () => new Response('nope', { status: 401 }),
  );
  assert.equal(res.status, 302);
  const value = res.headers.get('set-cookie').split(';')[0].slice('dbg_gate='.length);
  assert.equal((await verifySession(value, env.GATE_COOKIE_KEY)).user, 's9@AdobeID');
});

test('an account in no allowed org gets 403 and a way to switch profiles', async () => {
  const res = await callback([{ orgRef: { ident: 'C93E9CD3543FEBF20A4C98A7', authSrc: 'AdobeOrg' }, orgName: 'Some Org' }]);
  assert.equal(res.status, 403);
  const body = await res.text();
  assert.match(body, /m@adobe\.com/);
  assert.match(body, /Some Org/);
  assert.match(body, /prompt=login/);
});

test('newTabLinks leaves pages without main untouched', () => {
  assert.equal(newTabLinks('<p><a href="/a">a</a></p>'), '<p><a href="/a">a</a></p>');
});
