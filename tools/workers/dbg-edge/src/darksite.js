import { outbound } from './outbound.js';
import { bearerOk, sameSecret } from './secrets.js';
/**
 * Dark site (order 83): a stripped-down crisis page that replaces a brand's public pages during an
 * incident. Unit tests: test/dbg-edge-darksite.test.mjs; runbook: docs/demo-day.md.
 *
 * Content: one DA document per brand and language (/dbg-de/darksite, /dbg-en/darksite on dbg-com,
 * /ex-en/darksite on dbg-eurex): logo, a short notice, contacts, links to the IR announcements.
 * The cron keeps a copy of each published page (aem.live, never the preview; D1 IMPORTS,
 * darksite_copies: the document's text, cleaned, and the brand logo), so the dark site needs
 * nothing from aem.live, our APIs or third parties when it is shown.
 *
 * Switching a brand on, either way:
 * - manually: the DA sheet /darksite (env DARKSITE_SHEET, the published sheet on aem.live, so a
 *   switch needs publish rights), one row per brand (brand, darksite on/off, message), read at
 *   most every 30 s;
 * - by webhook: POST /api/darksite/switch?brand=dbg|eurex|all[&state=off] with the token in
 *   Authorization: Bearer … or cf-webhook-auth (a Cloudflare notification's secret); state in
 *   D1 darksite_switch until switched off the same way.
 * A brand that is on answers every page (GET/HEAD, no file extension or .html) with its dark site
 * in the visitor's language, 200 with no-store and x-darksite: on. APIs, /migration-status, the
 * sign-in, the archive, overlays, fragments and static files keep working.
 * Automatically: a page request that fails at aem.live, gets a 5xx or no answer within
 * ORIGIN_TIMEOUT_MS (8 s) answers with the copy (x-darksite: origin).
 * GET /api/darksite: the state per brand and the copies (public, nothing secret).
 * The whole feature is on when env DARKSITE_SHEET is set (wrangler.toml).
 */

const BRANDS = {
  dbg: {
    name: 'Deutsche Börse Group', site: 'dbg-com', langs: ['de', 'en'], logo: '/icons/dbg-logo.svg', color: '#00009a',
  },
  eurex: {
    name: 'Eurex', site: 'dbg-eurex', langs: ['en'], logo: '/icons/eurex-logo.svg', color: '#1c1c4c',
  },
};
const ON = ['on', 'an', 'ja', 'yes', 'true', '1', 'x', 'aktiv', 'active'];
const CACHE_MS = 30000;
const REFRESH_MS = 10 * 60000;
const TABLES = `CREATE TABLE IF NOT EXISTS darksite_copies (brand TEXT NOT NULL, lang TEXT NOT NULL, title TEXT,
  body TEXT NOT NULL, logo TEXT, source TEXT, fetched_at TEXT NOT NULL, PRIMARY KEY (brand, lang));
CREATE TABLE IF NOT EXISTS darksite_switch (brand TEXT PRIMARY KEY, on_since TEXT NOT NULL, by TEXT, note TEXT);`;
const TEXT = {
  de: { notice: 'Wichtiger Hinweis', fallback: 'Unsere Website ist vorübergehend nur eingeschränkt erreichbar.', updated: 'Stand' },
  en: { notice: 'Important notice', fallback: 'Our website is temporarily only partly available.', updated: 'As of' },
};

const key = (k) => String(k).toLowerCase().replace(/[\s_-]/g, '');
const brandKey = (v) => {
  const b = key(v);
  if (/^(dbg|group|gruppe|deutscheborse|deutscheboerse|deutscheborsegroup|deutscheboersegroup|dbgcom)/.test(b.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) return 'dbg';
  return b.startsWith('eurex') ? 'eurex' : null;
};

/** the sheet's rows: { dbg: { on, message }, eurex: { on, message } }; no row: off */
export function darksiteRows(sheet) {
  const out = { dbg: { on: false, message: '' }, eurex: { on: false, message: '' } };
  (sheet?.data || []).forEach((raw) => {
    const row = Object.fromEntries(Object.entries(raw).map(([k, v]) => [key(k), String(v ?? '').trim()]));
    const brand = brandKey(row.brand || row.marke || '');
    if (!brand) return;
    const state = (row.darksite ?? row.status ?? row.on ?? '').toLowerCase();
    out[brand] = { on: ON.includes(state), message: row.message || row.nachricht || row.hinweis || '' };
  });
  return out;
}

/** whether a request is a page the dark site replaces: GET/HEAD, no file extension (or .html) */
export function darksiteTarget(pathname, method) {
  if (!['GET', 'HEAD'].includes(String(method).toUpperCase())) return false;
  const p = String(pathname || '/');
  if (/^\/(api|_dbg-auth|_archive|_overlay)(\/|$)/.test(p) || /^\/migration-status(\/|$)/.test(p)) return false;
  const name = p.split('/').pop();
  if (name.endsWith('.plain.html')) return false;
  const dot = name.lastIndexOf('.');
  return dot < 1 || name.slice(dot + 1) === 'html';
}

/** the visitor's language: the path's (/dbg-en, /dbg-de), else Accept-Language; Eurex is English */
export function darksiteLang(brand, pathname, acceptLanguage) {
  if (brand === 'eurex') return 'en';
  if (/^\/dbg-en(\/|$)/.test(pathname)) return 'en';
  if (/^\/dbg-de(\/|$)/.test(pathname)) return 'de';
  const first = String(acceptLanguage || '').split(',').map((s) => s.trim().slice(0, 2).toLowerCase()).find((l) => ['de', 'en'].includes(l));
  return first || 'de';
}

/** a dark-site page of either brand (kept out of the site search; helix-query.yaml excludes it) */
export const isDarksitePath = (path) => /^(\/(dbg-de|dbg-en|ex-en))?\/darksite$/.test(String(path || ''));

/** the DA document of a brand's dark site in a language */
export const darksitePath = (brand, lang) => (brand === 'eurex' ? '/ex-en/darksite' : `/dbg-${lang === 'en' ? 'en' : 'de'}/darksite`);

/** removes the elements whose opening tag matches `open`, with their balanced content */
function removeBalanced(html, tag, open) {
  let out = html;
  for (let guard = 0; guard < 50; guard += 1) {
    const m = open.exec(out);
    if (!m) break;
    let depth = 0;
    const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
    re.lastIndex = m.index;
    let end = out.length;
    let t;
    // eslint-disable-next-line no-cond-assign
    while ((t = re.exec(out))) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) { end = re.lastIndex; break; }
    }
    out = out.slice(0, m.index) + out.slice(end);
  }
  return out;
}

/** the document's text and links: no scripts, styles, frames, media or metadata */
export function cleanDarkHtml(html) {
  let out = String(html || '');
  out = out.replace(/<(script|style|iframe|video|audio|object|noscript|template)\b[\s\S]*?<\/\1>/gi, '');
  out = out.replace(/<(picture)\b[\s\S]*?<\/picture>/gi, '').replace(/<(img|source|embed|link|meta)\b[^>]*>/gi, '');
  out = removeBalanced(out, 'div', /<div class="(metadata|section-metadata)"[^>]*>/i);
  out = out.replace(/\son\w+="[^"]*"/gi, '').replace(/href="javascript:[^"]*"/gi, 'href="#"');
  return out.replace(/<div>\s*<\/div>/g, '').trim();
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));

/** the standalone dark-site page: inline style and logo, nothing loaded from elsewhere */
export function darkPage({
  brand, lang, body, logo, message, updated,
}) {
  const b = BRANDS[brand] || BRANDS.dbg;
  const t = TEXT[lang] || TEXT.en;
  const svg = String(logo || '').replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<\?xml[^>]*>/, '');
  const content = String(body || '').trim() || `<h1>${t.notice}</h1><p>${t.fallback}</p>`;
  const time = updated ? `<p class="updated">${t.updated} ${esc(updated)}</p>` : '';
  return `<!DOCTYPE html>
<html lang="${lang === 'de' ? 'de' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${t.notice} – ${esc(b.name)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;background:#fff;line-height:1.5}
header{padding:20px 24px;border-bottom:4px solid ${b.color}}header svg{display:block;height:48px;width:auto;max-width:100%}
main{max-width:760px;margin:0 auto;padding:32px 24px}h1{color:${b.color};font-size:28px;line-height:1.2;margin:0 0 16px}
h2{color:${b.color};font-size:20px;margin:28px 0 8px}a{color:${b.color}}a:focus-visible{outline:2px solid ${b.color};outline-offset:2px}
.message{padding:12px 16px;border-left:4px solid #c00;background:#fdf2f2;margin:0 0 24px}.updated{color:#555;font-size:14px}
footer{max-width:760px;margin:0 auto;padding:16px 24px 32px;color:#555;font-size:14px}
</style>
</head>
<body>
<header><a href="/" aria-label="${esc(b.name)}">${svg || esc(b.name)}</a></header>
<main>
${message ? `<p class="message" role="status">${esc(message)}</p>\n` : ''}${content}
${time}
</main>
<footer>${esc(b.name)}</footer>
</body>
</html>
`;
}

/* ---------- the Worker side ---------- */

const enabled = (env) => Boolean(env.DARKSITE_SHEET && env.IMPORTS);
const clock = (env) => (env.DARKSITE_CLOCK || Date.now)();
let cached = null; // { at, state }
let tablesReady = false;

/** for tests: forget the cached state and the table check */
export function resetDarksite() {
  cached = null;
  tablesReady = false;
}

async function tables(env) {
  if (tablesReady) return;
  if (env.IMPORTS.exec) await env.IMPORTS.exec(TABLES.replace(/\n\s+/g, ' '));
  else await env.IMPORTS.batch(TABLES.split(';').filter((s) => s.trim()).map((s) => env.IMPORTS.prepare(s)));
  tablesReady = true;
}

async function readSheet(env) {
  try {
    const resp = await outbound(env.DARKSITE_SHEET, {
      headers: { 'cache-control': 'no-cache' },
      cf: { cacheTtlByStatus: { '200-299': 0, '300-599': 0 }, cacheEverything: true },
      signal: AbortSignal.timeout(4000),
    });
    return resp.ok ? darksiteRows(await resp.json()) : darksiteRows(null);
  } catch (e) {
    return darksiteRows(null);
  }
}

/** the state per brand: { dbg: { on, source, message, since }, eurex: … }, cached 30 s */
export async function darkState(env) {
  if (!enabled(env)) return { dbg: { on: false }, eurex: { on: false } };
  if (cached && clock(env) - cached.at < CACHE_MS) return cached.state;
  // the sheet and the switches at once (order 129); a read never sets up tables (the switch and
  // the cron do): a missing table is "off"
  const [sheet, switches] = await Promise.all([
    readSheet(env),
    env.IMPORTS.prepare('SELECT brand, on_since, by, note FROM darksite_switch').bind().all()
      .then((r) => r.results || [], () => []),
  ]);
  const state = {};
  Object.keys(BRANDS).forEach((brand) => {
    const sw = switches.find((s) => s.brand === brand);
    if (sw) {
      state[brand] = {
        on: true, source: 'webhook', message: sheet[brand].message || '', since: sw.on_since, by: sw.by,
      };
    } else state[brand] = { on: sheet[brand].on, source: sheet[brand].on ? 'sheet' : null, message: sheet[brand].message || '' };
  });
  cached = { at: clock(env), state };
  return state;
}

async function copyOf(env, brand, lang) {
  try {
    return await env.IMPORTS.prepare('SELECT * FROM darksite_copies WHERE brand = ? AND lang = ?').bind(brand, lang).first();
  } catch (e) {
    return null;
  }
}

/** the dark-site answer of a brand in a language (`reason`: on, or origin when aem.live failed) */
export async function darkResponse(env, brand, lang, reason, message = '') {
  const copy = await copyOf(env, brand, lang) || (lang !== 'de' ? null : await copyOf(env, brand, 'en'));
  const html = darkPage({
    brand, lang, body: copy?.body || '', logo: copy?.logo || '', message, updated: null,
  });
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-darksite': reason,
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}

/** the brand of a host from ORIGINS (dbg or eurex) */
export const brandOfHost = (host) => (String(host).toLowerCase().startsWith('eurex.') ? 'eurex' : 'dbg');

/** the dark site for this request when its brand is switched on, else null */
export async function darkFor(request, env) {
  if (!enabled(env)) return null;
  const url = new URL(request.url);
  if (!darksiteTarget(url.pathname, request.method)) return null;
  const brand = brandOfHost(url.hostname);
  const state = (await darkState(env))[brand];
  if (!state?.on) return null;
  const lang = darksiteLang(brand, url.pathname, request.headers.get('accept-language'));
  return darkResponse(env, brand, lang, 'on', state.message);
}

/** when aem.live fails for a page: the copy, if there is one, else null (the error stays) */
export async function darkOnFailure(request, env) {
  if (!enabled(env)) return null;
  const url = new URL(request.url);
  if (!darksiteTarget(url.pathname, request.method)) return null;
  const brand = brandOfHost(url.hostname);
  const lang = darksiteLang(brand, url.pathname, request.headers.get('accept-language'));
  if (!await copyOf(env, brand, lang)) return null;
  return darkResponse(env, brand, lang, 'origin', '');
}

/** cron: refresh each copy that is older than 10 minutes, from the published page only */
export async function refreshDarksites(env, now = new Date(clock(env))) {
  if (!enabled(env)) return [];
  await tables(env);
  const done = [];
  await Object.entries(BRANDS).reduce((p, [brand, b]) => p.then(async () => {
    let logo = null;
    await b.langs.reduce((q, lang) => q.then(async () => {
      const old = await copyOf(env, brand, lang);
      if (old && now.getTime() - Date.parse(old.fetched_at) < REFRESH_MS) return;
      const path = darksitePath(brand, lang);
      let body = null;
      let source = null;
      // the published page only: what a preview shows must not become the dark site (order 87)
      // eslint-disable-next-line no-restricted-syntax
      for (const tier of ['live']) {
        // eslint-disable-next-line no-await-in-loop
        const resp = await outbound(`https://main--${b.site}--moved-permanently.aem.${tier}${path}.plain.html`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
        if (resp?.ok) {
          // eslint-disable-next-line no-await-in-loop
          body = cleanDarkHtml(await resp.text());
          source = tier;
          break;
        }
      }
      if (!body) return;
      if (logo === null) {
        const resp = await outbound(`https://main--${b.site}--moved-permanently.aem.live${b.logo}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
        logo = resp?.ok ? await resp.text() : (old?.logo || '');
      }
      const title = (/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(body)?.[1] || '').replace(/<[^>]+>/g, '').trim();
      await env.IMPORTS.prepare(`INSERT INTO darksite_copies (brand, lang, title, body, logo, source, fetched_at)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(brand, lang) DO UPDATE SET title = excluded.title,
        body = excluded.body, logo = excluded.logo, source = excluded.source, fetched_at = excluded.fetched_at`)
        .bind(brand, lang, title, body, logo, source, now.toISOString()).run();
      done.push(`${brand}-${lang}`);
    }), Promise.resolve());
  }), Promise.resolve());
  return done;
}

// constant time (order 118): the Bearer token or a Cloudflare notification's secret
const tokenOk = async (request, env) => {
  const want = env.DARKSITE_TOKEN || env.IMPORT_TOKEN;
  if (!want) return false;
  return (await bearerOk(request, want)) || sameSecret(request.headers.get('cf-webhook-auth') || '', want);
};

const reply = (body, status = 200, maxAge = 0) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store', 'x-robots-tag': 'noindex, nofollow' },
});

/** the GET answer's cache (order 129): 30 s, as the state itself; per Cloudflare location */
const API_MAX_AGE = 30;
// eslint-disable-next-line no-restricted-globals
const apiCacheOf = (env) => env.DARKSITE_API_CACHE || (typeof caches === 'undefined' ? null : caches.default);

/** /api/darksite (GET: state and copies) and /api/darksite/switch (POST, token: on or off) */
export async function darksiteApi(request, env) {
  if (!enabled(env)) return reply({ error: 'unavailable', message: 'the dark site is not set up' }, 503);
  const url = new URL(request.url);
  if (url.pathname === '/api/darksite' && ['GET', 'HEAD'].includes(request.method)) {
    // the answer is kept 30 s in the location's cache (order 129: 644 ms when every request read
    // the sheet and D1 one after the other); the switch clears it
    const cache = apiCacheOf(env);
    const cacheKey = `${url.origin}/__darksite-api`;
    const hit = cache ? await cache.match(cacheKey).catch(() => null) : null;
    if (hit) return hit;
    const [state, copies] = await Promise.all([
      darkState(env),
      env.IMPORTS.prepare('SELECT brand, lang, title, source, fetched_at, length(body) AS bytes FROM darksite_copies ORDER BY brand, lang').bind().all()
        .then((r) => (r.results || []).map((c) => ({
          brand: c.brand,
          lang: c.lang,
          title: c.title,
          source: c.source,
          fetchedAt: c.fetched_at,
          bytes: c.bytes,
        })), () => []),
    ]);
    const answer = reply({ brands: state, copies }, 200, API_MAX_AGE);
    if (cache) await cache.put(cacheKey, answer.clone()).catch(() => {});
    return answer;
  }
  if (url.pathname === '/api/darksite/switch') {
    if (request.method !== 'POST') return reply({ error: 'method-not-allowed', message: 'only POST' }, 405);
    if (!(await tokenOk(request, env))) return reply({ error: 'unauthorized', message: 'send the token as Bearer or cf-webhook-auth' }, 401);
    const which = String(url.searchParams.get('brand') || '').toLowerCase();
    const list = which === 'all' ? Object.keys(BRANDS) : [brandKey(which)].filter(Boolean);
    if (!list.length) return reply({ error: 'bad-brand', message: 'brand must be dbg, eurex or all' }, 400);
    const on = String(url.searchParams.get('state') || 'on').toLowerCase() !== 'off';
    const payload = await request.text().catch(() => '');
    const note = payload.slice(0, 300) || null;
    await tables(env);
    await list.reduce((p, brand) => p.then(() => (on
      ? env.IMPORTS.prepare(`INSERT INTO darksite_switch (brand, on_since, by, note) VALUES (?, ?, ?, ?)
          ON CONFLICT(brand) DO UPDATE SET on_since = excluded.on_since, by = excluded.by, note = excluded.note`)
        .bind(brand, new Date(clock(env)).toISOString(), request.headers.get('cf-webhook-auth') ? 'cloudflare-notification' : 'webhook', note).run()
      : env.IMPORTS.prepare('DELETE FROM darksite_switch WHERE brand = ?').bind(brand).run())), Promise.resolve());
    cached = null;
    await apiCacheOf(env)?.delete(`${url.origin}/__darksite-api`).catch(() => {});
    return reply({ ok: true, state: on ? 'on' : 'off', brands: list });
  }
  return reply({ error: 'not-found', message: `no API at ${url.pathname}` }, 404);
}
