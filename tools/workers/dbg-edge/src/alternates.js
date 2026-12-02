/**
 * hreflang alternates of the group pages (order 134), from the language map (the DA sheet
 * /language-map of dbg-com, columns de and en) and the language switch's own lookup
 * (languagePair in blocks/header/lang-switch.js: the switch and the alternates name the same
 * twin). Written by the Worker, so crawlers and headless clients see them without scripts:
 *
 * - into the head of a group page with a twin on the brand host: de, en and x-default (the German
 *   page, where / leads), absolute on the brand host; the canonical stays as it is;
 * - into /sitemap.xml of the brand host as xhtml:link, for a pair only when both twins are in it;
 * - as `alternates` of /api/content and GraphQL Page (api/content.js, api/graphql-schema.js).
 *
 * The map is read from the group origin through the Cloudflare cache (5 minutes, as the search
 * reads it) and kept in the isolate 5 minutes. A page waits for it at most LANGUAGE_MAP_BUDGET_MS
 * (300 ms); a read that takes longer finishes in the background for the next page, and a failed
 * read leaves the page as it is. Eurex is English only: never any alternates there.
 * Tests: test/dbg-edge-alternates.test.mjs.
 */
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import { languagePair } from '../../../../blocks/header/lang-switch.js';
/* eslint-enable import/no-relative-packages */
import { outbound } from './outbound.js';
import { brands } from './origins.js';

const KEEP_MS = 300000;
const RETRY_MS = 30000;
const BUDGET_MS = 300;
/** how much of a page is read looking for </head> (the head of a page is about 3 KB) */
const HEAD_LIMIT = 65536;

let memo = null; // { rows, at, ok }
let pending = null;

/** for the tests: forget the isolate's copy */
export function resetLanguageMap() {
  memo = null;
  pending = null;
}

const groupOf = (env) => brands(env).find((b) => b.brand === 'dbg') || null;

/** the map's rows, or null when it does not answer (as JSON with data) */
async function readRows(env) {
  const group = groupOf(env);
  if (!group) return null;
  try {
    const resp = await outbound(`https://${group.origin}/language-map.json`, {
      cf: { cacheTtlByStatus: { '200-299': 300, '300-599': 0 }, cacheEverything: true },
    });
    if (!resp.ok) return null;
    const body = await resp.json();
    return Array.isArray(body?.data) ? body.data : null;
  } catch {
    return null;
  }
}

/**
 * the language map's rows: the isolate's copy (5 minutes; a failed read is tried again after 30 s),
 * else one read shared by every request of the isolate; [] when it failed. `budgetMs` bounds the
 * wait: when the read takes longer, null now, and ctx.waitUntil keeps the read going for the next.
 */
export async function languageRows(env, ctx, budgetMs = null) {
  const now = Date.now();
  if (memo && now - memo.at < (memo.ok ? KEEP_MS : RETRY_MS)) return memo.rows;
  if (!pending) {
    pending = readRows(env).then((rows) => {
      // a failed read keeps an older good copy (another 5 minutes), else [] for 30 s
      const kept = memo?.ok ? memo.rows : [];
      memo = { rows: rows || kept, at: Date.now(), ok: Boolean(rows) || Boolean(memo?.ok) };
      pending = null;
      return memo.rows;
    });
  }
  const read = pending;
  // an older copy answers at once while a new one is read
  if (memo?.ok) {
    ctx?.waitUntil?.(read);
    return memo.rows;
  }
  if (budgetMs === null) return read;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), budgetMs); });
  const rows = await Promise.race([read, late]);
  clearTimeout(timer);
  if (rows === null) ctx?.waitUntil?.(read);
  return rows;
}

const budgetOf = (env) => {
  const n = Number(env?.LANGUAGE_MAP_BUDGET_MS);
  return Number.isFinite(n) && n >= 0 ? n : BUDGET_MS;
};

const urlOf = (host, path) => `https://${host}${path.split('/').map((s) => encodeURIComponent(s)).join('/')}`;

/** [{ lang, path, url }] of a pair (de first), absolute on `host`; [] without a pair */
export function alternatesOf(pair, host) {
  if (!pair) return [];
  return ['de', 'en'].map((lang) => ({ lang, path: pair[lang], url: urlOf(host, pair[lang]) }));
}

const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** the <link rel="alternate"> lines: de, en and x-default (the German page) */
export function headLinks(alternates) {
  if (!alternates?.length) return '';
  const de = alternates.find((a) => a.lang === 'de');
  return [...alternates, ...(de ? [{ lang: 'x-default', url: de.url }] : [])]
    .map((a) => `<link rel="alternate" hreflang="${a.lang}" href="${escapeAttr(a.url)}">\n`).join('');
}

/**
 * the body with `markup` before the first </head>: read up to the end of the head (at most 64 KB),
 * then passed on as it comes (as UTF-8 text: the pages are). A head that has hreflang links
 * already, or none found, stays as it is.
 */
export function injectIntoHead(body, markup) {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let head = '';
  let done = false;
  return body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      // after the head, the text goes on through the same decoder: a character split between
      // two chunks stays whole
      const text = decoder.decode(chunk, { stream: true });
      if (done) {
        if (text) controller.enqueue(encoder.encode(text));
        return;
      }
      head += text;
      const at = head.search(/<\/head>/i);
      if (at >= 0) {
        done = true;
        const out = /hreflang=/i.test(head.slice(0, at)) ? head : `${head.slice(0, at)}${markup}${head.slice(at)}`;
        controller.enqueue(encoder.encode(out));
      } else if (head.length > HEAD_LIMIT) {
        done = true;
        controller.enqueue(encoder.encode(head));
      }
    },
    flush(controller) {
      const rest = (done ? '' : head) + decoder.decode();
      if (rest) controller.enqueue(encoder.encode(rest));
    },
  }));
}

/**
 * xhtml:link alternates (de, en, x-default) in a sitemap: on each <url> whose <loc> has a twin in
 * the map, only when the twin's <loc> is in the same sitemap (both published and indexed). A <url>
 * with xhtml:link already stays as it is; the xhtml namespace is declared when missing.
 */
export function sitemapAlternates(xml, rows, host) {
  const text = String(xml);
  if (!/<urlset\b/.test(text)) return text;
  const origin = `https://${host}`;
  const locOf = (block) => /<loc>\s*([^<]+?)\s*<\/loc>/.exec(block)?.[1] || null;
  const paths = new Set();
  text.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
    const loc = locOf(block);
    if (loc && loc.startsWith(`${origin}/`)) paths.add(loc.slice(origin.length));
    return block;
  });
  let out = text.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
    const loc = locOf(block);
    if (!loc || !loc.startsWith(`${origin}/`) || block.includes('<xhtml:link')) return block;
    const pair = languagePair(rows, loc.slice(origin.length));
    if (!pair || !paths.has(pair.de) || !paths.has(pair.en)) return block;
    const alts = alternatesOf(pair, host);
    const indent = /\n(\s*)<loc>/.exec(block)?.[1] ?? '    ';
    const lines = [...alts, { lang: 'x-default', url: alts[0].url }]
      .map((a) => `\n${indent}<xhtml:link rel="alternate" hreflang="${a.lang}" href="${escapeAttr(a.url)}"/>`).join('');
    return block.replace(/<\/loc>/, `</loc>${lines}`);
  });
  if (out !== text && !/<urlset\b[^>]*xmlns:xhtml=/.test(out)) {
    out = out.replace(/<urlset\b([^>]*)>/, '<urlset$1 xmlns:xhtml="http://www.w3.org/1999/xhtml">');
  }
  return out;
}

/** the group site's host, when `hostname` is it */
const groupHost = (env, hostname) => {
  const group = groupOf(env);
  return group && group.host === String(hostname).toLowerCase() ? group.host : null;
};

/** the alternates of a page path on a host: [] on Eurex, without a twin or when the map fails */
export async function pageAlternates(env, ctx, hostname, path, budgetMs = 2000) {
  const host = groupHost(env, hostname);
  if (!host || !/^\/dbg-(de|en)(\/|$)/i.test(path)) return [];
  const rows = await languageRows(env, ctx, budgetMs);
  return alternatesOf(rows && languagePair(rows, path), host);
}

/**
 * a page or the sitemap of the brand host with its alternates (the request's answer otherwise as
 * it is). `rowsPromise` was started with the page request, so the map is read while the origin
 * answers.
 */
export async function withAlternates(request, resp, env, ctx, rowsPromise) {
  const url = new URL(request.url);
  const host = groupHost(env, url.hostname);
  if (!host || request.method !== 'GET' || resp.status !== 200 || !resp.body) return resp;
  const type = resp.headers.get('content-type') || '';
  const sitemap = url.pathname === '/sitemap.xml' && /xml/i.test(type);
  const pageReq = /^text\/html/i.test(type) && /^\/dbg-(de|en)(\/|$)/i.test(url.pathname);
  if (!sitemap && !pageReq) return resp;
  const rows = await (rowsPromise || languageRows(env, ctx, budgetOf(env)));
  if (!rows?.length) return resp;
  if (sitemap) {
    const xml = await resp.text();
    const out = new Response(sitemapAlternates(xml, rows, host), resp);
    out.headers.delete('content-length');
    return out;
  }
  const markup = headLinks(alternatesOf(languagePair(rows, url.pathname), host));
  if (!markup) return resp;
  const out = new Response(injectIntoHead(resp.body, markup), resp);
  out.headers.delete('content-length');
  const etag = out.headers.get('etag');
  if (etag && !etag.startsWith('W/')) out.headers.set('etag', `W/${etag}`);
  return out;
}

/** start the map read for a request that may need it (a group page or the brand host's sitemap) */
export function alternatesFor(request, env, ctx) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || !groupHost(env, url.hostname)) return null;
  if (url.pathname !== '/sitemap.xml' && !/^\/dbg-(de|en)(\/[^.]*)?$/i.test(url.pathname)) return null;
  return languageRows(env, ctx, url.pathname === '/sitemap.xml' ? 2000 : budgetOf(env));
}
