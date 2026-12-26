import { outbound } from './outbound.js';
/**
 * Sign-in gate for the showcase's meta pages (/migration-status and its subpages), ported from
 * the Lufthansa showcase's gate (moved-permanently/lh-backends, src/modules/gate). A visitor signs
 * in with Adobe IMS; members of an allowed IMS org get a signed session cookie (8 hours) and the
 * page from the brand origin, never cached. Every brand host is gated the same way.
 *
 *   GET /migration-status*   valid session: the page, private; otherwise 302 to the sign-in
 *   GET /_dbg-auth/login     302 to IMS authorize (?return=<path>; ?prompt=login: another profile)
 *   GET /_dbg-auth/callback  code -> token -> the user's orgs; allowed: cookie + 302 back; else 403
 *   GET /_dbg-auth/logout    clears the session cookie
 *
 * A sign-in can carry one task (signIn, e.g. import/take-out.js): it is signed into the state
 * cookie, the callback runs it with the fresh access token of the user, puts its result into a
 * cookie the page reads, and forgets the token. The token is never stored.
 *
 * Config: vars IMS_CLIENT_ID, GATE_ALLOWED_ORGS (comma list of <id>@AdobeOrg), optional IMS_BASE;
 * secrets IMS_CLIENT_SECRET (Developer Console credential) and GATE_COOKIE_KEY (HMAC key).
 * Without them the gated paths answer 503: the gate never serves a page it cannot check.
 */
export const GATED_PREFIX = '/migration-status';
export const AUTH_PREFIX = '/_dbg-auth/';

/** A 302 that no search engine follows into the index. */
export function redirect(location, headers = {}) {
  return new Response(null, {
    status: 302,
    headers: {
      location, 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...headers,
    },
  });
}

const SESSION_COOKIE = 'dbg_gate';
const STATE_COOKIE = 'dbg_gate_state';
const SESSION_SECONDS = 8 * 60 * 60;
const STATE_SECONDS = 10 * 60;
const RESULT_SECONDS = 2 * 60;
const SCOPES = 'openid,AdobeID,read_organizations';

const enc = new TextEncoder();

function b64url(bytes) {
  let s = '';
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text) {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function config(env) {
  const needed = ['IMS_CLIENT_ID', 'IMS_CLIENT_SECRET', 'GATE_COOKIE_KEY', 'GATE_ALLOWED_ORGS'];
  if (needed.some((k) => !env[k])) return null;
  return {
    clientId: env.IMS_CLIENT_ID,
    clientSecret: env.IMS_CLIENT_SECRET,
    cookieKey: env.GATE_COOKIE_KEY,
    allowedOrgs: env.GATE_ALLOWED_ORGS.split(',').map((s) => s.trim()).filter(Boolean),
    ims: (env.IMS_BASE || 'https://ims-na1.adobelogin.com').replace(/\/$/, ''),
  };
}

function cookies(request) {
  const out = {};
  (request.headers.get('cookie') || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

function cookie(name, value, maxAge, path = '/') {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** The email of the IMS profile (some id tokens carry none); null when IMS does not say. */
async function profileEmail(cfg, accessToken) {
  try {
    const resp = await outbound(`${cfg.ims}/ims/profile/v1`, { headers: { authorization: `Bearer ${accessToken}` } });
    return resp.ok ? ((await resp.json()).email || null) : null;
  } catch (e) {
    return null;
  }
}

export async function signSession(payload, secret) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export async function verifySession(value, secret, now = Date.now()) {
  if (!value || !value.includes('.')) return null;
  const [body, sig] = value.split('.');
  try {
    const key = await hmacKey(secret);
    const ok = await crypto.subtle.verify('HMAC', key, fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return payload.exp * 1000 > now ? payload : null;
  } catch {
    return null;
  }
}

/** Only gated paths may be a return target (no open redirect). */
export function safeReturn(value) {
  const ok = typeof value === 'string' && value.startsWith(GATED_PREFIX) && !value.startsWith('//');
  return ok ? value : GATED_PREFIX;
}

function page(status, title, body, headers = {}) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;line-height:1.5;color:#00004b}a{color:#00004b}</style>
</head><body>${body}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...headers,
    },
  });
}

const notConfigured = () => page(503, 'Not available', '<h1>Not available</h1><p>The sign-in for this page is not set up yet.</p>');

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));

/**
 * Opens the page's own links in a new tab: every <a href> inside <main> except in-page anchors
 * and links that already set a target gets target="_blank" rel="noopener" (a target in the DA
 * document does not survive the pipeline). Header and footer load separately and stay as they are.
 */
export function newTabLinks(html) {
  const start = html.indexOf('<main');
  const end = html.lastIndexOf('</main>');
  if (start < 0 || end < start) return html;
  const body = html.slice(start, end).replace(/<a\s([^>]*)>/g, (tag, attrs) => {
    const href = /\bhref="([^"]*)"/.exec(attrs);
    if (!href || href[1].startsWith('#') || /\btarget=/.test(attrs)) return tag;
    return `<a ${attrs} target="_blank" rel="noopener">`;
  });
  return html.slice(0, start) + body + html.slice(end);
}

async function serveGated(request, cfg, serve) {
  const url = new URL(request.url);
  const session = await verifySession(cookies(request)[SESSION_COOKIE], cfg.cookieKey);
  if (!session) return redirect(`${AUTH_PREFIX}login?return=${encodeURIComponent(url.pathname + url.search)}`);
  const upstream = new Request(request);
  upstream.headers.delete('cookie');
  const resp = await serve(upstream);
  resp.headers.set('cache-control', 'private, no-store');
  resp.headers.set('vary', 'cookie');
  if (resp.status === 200 && (resp.headers.get('content-type') || '').startsWith('text/html')) {
    const headers = new Headers(resp.headers);
    headers.delete('content-length');
    return new Response(newTabLinks(await resp.text()), { status: 200, headers });
  }
  return resp;
}

/**
 * the IMS address of a sign-in and its state cookie; `task`: a signed task for the callback,
 * `user`: the person's email when it is known. IMS fills it in, and with adobe.com alone it goes
 * straight to Adobe's company sign-in, without the email page and the choice of an account.
 */
function authorization(cfg, origin, target, { task = '', prompt = false, user = '' } = {}) {
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const authorize = new URL(`${cfg.ims}/ims/authorize/v2`);
  authorize.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: `${origin}${AUTH_PREFIX}callback`,
    scope: SCOPES,
    response_type: 'code',
    state,
    ...(prompt ? { prompt: 'login' } : {}),
    ...(user.includes('@') ? { puser: user.endsWith('@adobe.com') ? 'adobe.com' : user } : {}),
  }).toString();
  const value = `${state}.${b64url(enc.encode(target))}${task && `.${task}`}`;
  return {
    location: authorize.toString(),
    stateCookie: cookie(STATE_COOKIE, value, STATE_SECONDS, AUTH_PREFIX.slice(0, -1)),
  };
}

function login(request, cfg) {
  const url = new URL(request.url);
  const to = authorization(cfg, url.origin, safeReturn(url.searchParams.get('return')), {
    prompt: url.searchParams.get('prompt') === 'login',
  });
  return redirect(to.location, { 'set-cookie': to.stateCookie });
}

/**
 * a sign-in of `user` that runs `task` ({ task: <name>, … }) in its callback and returns to
 * `target`: { location, stateCookie }, or null when the gate is not set up
 */
export async function signIn(request, env, target, task, user) {
  const cfg = config(env);
  if (!cfg) return null;
  const signed = await signSession(
    { ...task, exp: Math.floor(Date.now() / 1000) + STATE_SECONDS },
    cfg.cookieKey,
  );
  return authorization(cfg, new URL(request.url).origin, safeReturn(target), {
    task: signed, user,
  });
}

function claims(idToken) {
  try {
    return JSON.parse(new TextDecoder().decode(fromB64url(idToken.split('.')[1])));
  } catch {
    return {};
  }
}

async function callback(request, env, cfg, tasks) {
  const url = new URL(request.url);
  const [state, target64, ...signed] = (cookies(request)[STATE_COOKIE] || '').split('.');
  const clearState = cookie(STATE_COOKIE, '', 0, AUTH_PREFIX.slice(0, -1));
  const again = `<a href="${GATED_PREFIX}">Try again</a>`;
  if (!state || url.searchParams.get('state') !== state) {
    return page(400, 'Sign-in expired', `<h1>Sign-in expired</h1><p>${again}.</p>`, { 'set-cookie': clearState });
  }
  let target = GATED_PREFIX;
  try {
    target = safeReturn(new TextDecoder().decode(fromB64url(target64)));
  } catch { /* default */ }
  const task = await verifySession(signed.join('.'), cfg.cookieKey);
  const unchanged = task ? ' The page stays as it was.' : '';
  const code = url.searchParams.get('code');
  if (!code) {
    return page(403, 'Not signed in', `<h1>Not signed in</h1><p>The Adobe sign-in did not complete.${unchanged} ${again}.</p>`, { 'set-cookie': clearState });
  }
  const tokenRes = await outbound(`${cfg.ims}/ims/token/v3`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: cfg.clientId, client_secret: cfg.clientSecret, code,
    }),
  });
  if (!tokenRes.ok) {
    // eslint-disable-next-line no-console
    console.error('gate: token exchange failed', tokenRes.status);
    return page(502, 'Sign-in failed', `<h1>Sign-in failed</h1><p>Adobe did not accept the sign-in.${unchanged} ${again}.</p>`, { 'set-cookie': clearState });
  }
  const token = await tokenRes.json();
  const orgsRes = await outbound(`${cfg.ims}/ims/organizations/v5`, { headers: { authorization: `Bearer ${token.access_token}` } });
  const orgs = orgsRes.ok ? await orgsRes.json() : [];
  const memberships = (Array.isArray(orgs) ? orgs : []).map((o) => ({
    id: `${o.orgRef?.ident}@${o.orgRef?.authSrc}`, name: o.orgName,
  }));
  const allowed = memberships.filter((o) => cfg.allowedOrgs.includes(o.id));
  const who = claims(token.id_token || '');
  const email = who.email || await profileEmail(cfg, token.access_token);
  const user = (email || '').toLowerCase() || who.name || who.sub || 'this account';
  if (!allowed.length) {
    const names = memberships.map((o) => escape(o.name)).join(', ') || 'none';
    const other = `${AUTH_PREFIX}login?prompt=login&amp;return=${encodeURIComponent(target)}`;
    return page(403, 'No access', `<h1>No access</h1>
<p>You are signed in to Adobe as ${escape(user)}. This page is only for the Deutsche Börse showcase team, and none of
this account's organizations (${names}) has access.${unchanged}</p>
<p>If you have several Adobe profiles, <a href="${other}">sign in with a different profile</a>.</p>`, { 'set-cookie': clearState });
  }
  const value = await signSession({
    sub: who.sub || null,
    user,
    orgs: allowed.map((o) => o.id),
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  }, cfg.cookieKey);
  const headers = new Headers({ location: target, 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
  headers.append('set-cookie', cookie(SESSION_COOKIE, value, SESSION_SECONDS));
  headers.append('set-cookie', clearState);
  if (task && tasks[task.task]) {
    const { cookie: name, result } = await tasks[task.task](env, task, {
      user, token: token.access_token,
    });
    // read once by the page the sign-in returns to
    headers.append('set-cookie', `${name}=${encodeURIComponent(JSON.stringify(result))}; Path=${GATED_PREFIX}; Max-Age=${RESULT_SECONDS}; Secure; SameSite=Lax`);
  }
  return new Response(null, { status: 302, headers });
}

const logout = () => page(200, 'Signed out', `<h1>Signed out</h1><p><a href="${GATED_PREFIX}">Sign in again</a>.</p>`, {
  'set-cookie': cookie(SESSION_COOKIE, '', 0),
});

/**
 * The gate in front of serve(request): auth routes and gated paths are answered here,
 * everything else goes straight to serve. `tasks`: { name: (env, task, { user, token }) =>
 * { cookie, result } }, what a sign-in may run in its callback.
 */
export async function gate(request, env, serve, tasks = {}) {
  const { pathname } = new URL(request.url);
  const gated = pathname.startsWith(GATED_PREFIX);
  const auth = pathname.startsWith(AUTH_PREFIX);
  if (!gated && !auth) return serve(request);
  const cfg = config(env);
  if (!cfg) return notConfigured();
  if (gated) return serveGated(request, cfg, serve);
  if (pathname === `${AUTH_PREFIX}login`) return login(request, cfg);
  if (pathname === `${AUTH_PREFIX}callback`) return callback(request, env, cfg, tasks);
  if (pathname === `${AUTH_PREFIX}logout`) return logout();
  return page(404, 'Not found', '<h1>Not found</h1>');
}
