/**
 * hreflang alternates of the group pages (order 134) and, since order 138, of the Eurex pages
 * (/ex-de next to /ex-en), each brand from its own language map (the DA sheet /language-map of
 * dbg-com or dbg-eurex, columns de and en) and the language switch's own lookup (languagePair in
 * blocks/header/lang-switch.js for the group; folderPair, the same lookup for the /ex- folders).
 * Written by the Worker, so crawlers and headless clients see them without scripts:
 *
 * - into the head of a page with a twin on its brand host: de, en and x-default (the group: the
 *   German page, where / leads; Eurex: the English page, its home is /ex-en), absolute on the
 *   brand host; the canonical stays as it is;
 * - into /sitemap.xml of the brand host as xhtml:link, for a pair only when both twins are in it;
 * - as `alternates` of /api/content and GraphQL Page (api/content.js, api/graphql-schema.js).
 *
 * Each map is read from its brand's origin through the Cloudflare cache (5 minutes, as the search
 * reads it) and kept in the isolate 5 minutes. A page waits for it at most LANGUAGE_MAP_BUDGET_MS
 * (300 ms); a read that takes longer finishes in the background for the next page, and a failed
 * read leaves the page as it is. Requests share the rows, never a running read: the runtime
 * settles a promise only while the request that created it runs, so one shared read of a request
 * that had ended (a 404, a visitor gone) made every later page of the isolate a 500. While a
 * map has no rows (Eurex until its German pages land), nothing changes. Tests:
 * test/dbg-edge-alternates.test.mjs, test/dbg-edge-eurex-de.test.mjs.
 */
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import { languagePair, normalizePath, indexPath } from '../../../../blocks/header/lang-switch.js';
/* eslint-enable import/no-relative-packages */
import { outbound } from './outbound.js';
import { isPublicPage } from './changes-log.js';
import { brands } from './origins.js';

const KEEP_MS = 300000;
const RETRY_MS = 30000;
const BUDGET_MS = 300;
/** how much of a page is read looking for </head> (the head of a page is about 3 KB) */
const HEAD_LIMIT = 65536;

/**
 * the brands with language folders (order 138: Eurex too, /ex-de next to /ex-en): their folder
 * prefix and x-default, the page a visitor without a matching language gets (where / leads)
 */
const SITES = {
  dbg: { prefix: 'dbg', xDefault: 'de' },
  eurex: { prefix: 'ex', xDefault: 'en' },
};
const folderOf = (prefix) => new RegExp(`^/${prefix}-(de|en)(/|$)`, 'i');

/**
 * { de, en }: a page and its twin from a brand's language map, or null without a twin or outside
 * its folders (/<prefix>-de, /<prefix>-en). The language switch's own lookup, for any brand; for
 * the group it is languagePair itself (tested to agree over the live map).
 */
export function folderPair(rows, pagePath, prefix) {
  const path = normalizePath(pagePath);
  const lang = (folderOf(prefix).exec(path) || [])[1]?.toLowerCase() || null;
  if (!lang) return null;
  const other = lang === 'de' ? 'en' : 'de';
  const list = (rows || []).filter((r) => r && r[lang]);
  const index = indexPath(pagePath);
  const indexRow = index && list.find((r) => indexPath(r[lang]) === index);
  if (indexRow) {
    const to = indexRow[other];
    return to ? { [lang]: index, [other]: indexPath(to) || normalizePath(to) } : null;
  }
  const row = list.find((r) => !indexPath(r[lang]) && normalizePath(r[lang]) === path);
  return row && row[other] ? { [lang]: path, [other]: normalizePath(row[other]) } : null;
}

/** the pair of a path on a brand: the group through the switch's languagePair (order 134) */
const pairOf = (brand, rows, path) => (brand === 'dbg' ? languagePair(rows, path) : folderPair(rows, path, SITES[brand].prefix));

const memos = new Map(); // brand -> { rows, at, ok }
const pendings = new WeakMap(); // a request's ctx -> brand -> its read under way

/** for the tests: forget the isolate's copies */
export function resetLanguageMap() {
  memos.clear();
}

const siteOf = (env, brand) => brands(env).find((b) => b.brand === brand) || null;

/** the map's rows, or null when it does not answer (as JSON with data) */
async function readRows(env, brand) {
  const site = siteOf(env, brand);
  if (!site) return null;
  try {
    const resp = await outbound(`https://${site.origin}/language-map.json`, {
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
 * a brand's language map rows: the isolate's copy (5 minutes; a failed read is tried again after
 * 30 s), else one read per request, which ctx.waitUntil keeps going after the answer; [] when it
 * failed. `budgetMs` bounds the wait: when the read takes longer, null now.
 */
export async function languageRows(env, ctx, budgetMs = null, brand = 'dbg') {
  const now = Date.now();
  const memo = memos.get(brand);
  if (memo && now - memo.at < (memo.ok ? KEEP_MS : RETRY_MS)) return memo.rows;
  const own = (ctx && pendings.get(ctx)) || new Map();
  if (ctx) pendings.set(ctx, own);
  if (!own.has(brand)) {
    own.set(brand, readRows(env, brand).then((rows) => {
      // a failed read keeps an older good copy (another 5 minutes), else [] for 30 s
      const old = memos.get(brand);
      const kept = old?.ok ? old.rows : [];
      const next = { rows: rows || kept, at: Date.now(), ok: Boolean(rows) || Boolean(old?.ok) };
      memos.set(brand, next);
      own.delete(brand);
      return next.rows;
    }));
    ctx?.waitUntil?.(own.get(brand));
  }
  const read = own.get(brand);
  // an older copy answers at once while a new one is read
  if (memo?.ok) return memo.rows;
  if (budgetMs === null) return read;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), budgetMs); });
  const rows = await Promise.race([read, late]);
  clearTimeout(timer);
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

/**
 * the <link rel="alternate"> lines: de, en and x-default (the group: the German page; Eurex: the
 * English page)
 */
export function headLinks(alternates, xDefault = 'de') {
  if (!alternates?.length) return '';
  const fallback = alternates.find((a) => a.lang === xDefault);
  return [...alternates, ...(fallback ? [{ lang: 'x-default', url: fallback.url }] : [])]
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
export function sitemapAlternates(xml, rows, host, brand = 'dbg') {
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
    const pair = pairOf(brand, rows, loc.slice(origin.length));
    if (!pair || !paths.has(pair.de) || !paths.has(pair.en)) return block;
    const alts = alternatesOf(pair, host);
    const indent = /\n(\s*)<loc>/.exec(block)?.[1] ?? '    ';
    const lines = [...alts, { lang: 'x-default', url: alts.find((a) => a.lang === SITES[brand].xDefault).url }]
      .map((a) => `\n${indent}<xhtml:link rel="alternate" hreflang="${a.lang}" href="${escapeAttr(a.url)}"/>`).join('');
    return block.replace(/<\/loc>/, `</loc>${lines}`);
  });
  if (out !== text && !/<urlset\b[^>]*xmlns:xhtml=/.test(out)) {
    out = out.replace(/<urlset\b([^>]*)>/, '<urlset$1 xmlns:xhtml="http://www.w3.org/1999/xhtml">');
  }
  return out;
}

/**
 * a sitemap without the paths the query index leaves out (helix-query.yaml: nav and footer
 * fragments, library, drafts, variants …, the same test as the change feed's). The Eurex sitemap
 * listed /nav, /footer, /ex-de/nav and /ex-de/footer (order 149); the group's lists none.
 */
export function sitemapPagesOnly(xml) {
  const text = String(xml);
  if (!/<urlset\b/.test(text)) return text;
  return text.replace(/[ \t]*<url>[\s\S]*?<\/url>\n?/g, (block) => {
    const loc = /<loc>\s*([^<]+?)\s*<\/loc>/.exec(block)?.[1];
    let path = null;
    try {
      path = loc ? new URL(loc).pathname : null;
    } catch { /* not a URL: kept */ }
    return path && !isPublicPage(path.replace(/\/$/, '') || '/') ? '' : block;
  });
}

/** the brand of a host with language folders: { brand, host, prefix, xDefault } or null */
const brandHost = (env, hostname) => {
  const site = brands(env).find((b) => b.host === String(hostname).toLowerCase() && SITES[b.brand]);
  return site ? { brand: site.brand, host: site.host, ...SITES[site.brand] } : null;
};

/**
 * the alternates of a page path on a host: [] without a twin, outside the brand's folders or when
 * the map fails
 */
export async function pageAlternates(env, ctx, hostname, path, budgetMs = 2000) {
  const site = brandHost(env, hostname);
  if (!site || !folderOf(site.prefix).test(path)) return [];
  const rows = await languageRows(env, ctx, budgetMs, site.brand);
  return alternatesOf(rows && pairOf(site.brand, rows, path), site.host);
}

/**
 * a page or the sitemap of the brand host with its alternates (the request's answer otherwise as
 * it is). `rowsPromise` was started with the page request, so the map is read while the origin
 * answers.
 */
/** an answer without the origin's validators (they describe the origin's body, not ours) */
function withoutValidators(resp) {
  const out = new Response(resp.body, resp);
  out.headers.delete('etag');
  out.headers.delete('last-modified');
  return out;
}

export async function withAlternates(request, resp, env, ctx, rowsPromise) {
  const url = new URL(request.url);
  const site = brandHost(env, url.hostname);
  // a HEAD of the sitemap: the GET's headers, so no validators to revalidate against (order 151)
  if (site && request.method === 'HEAD' && resp.status === 200 && url.pathname === '/sitemap.xml') return withoutValidators(resp);
  if (!site || request.method !== 'GET' || resp.status !== 200 || !resp.body) return resp;
  const type = resp.headers.get('content-type') || '';
  const sitemap = url.pathname === '/sitemap.xml' && /xml/i.test(type);
  const pageReq = /^text\/html/i.test(type) && folderOf(site.prefix).test(url.pathname);
  if (!sitemap && !pageReq) return resp;
  const rows = await (rowsPromise || languageRows(env, ctx, budgetOf(env), site.brand));
  if (sitemap) {
    // pages only (order 149), then the alternates where the map has rows
    const pages = sitemapPagesOnly(await resp.text());
    const xml = rows?.length ? sitemapAlternates(pages, rows, site.host, site.brand) : pages;
    // the origin's validators describe its body, not this one (order 151): a 304 against them
    // would keep a list from before the map or the filter changed
    const out = withoutValidators(new Response(xml, resp));
    out.headers.delete('content-length');
    return out;
  }
  if (!rows?.length) return resp;
  const pair = pairOf(site.brand, rows, url.pathname);
  const markup = headLinks(alternatesOf(pair, site.host), site.xDefault);
  if (!markup) return resp;
  const out = new Response(injectIntoHead(resp.body, markup), resp);
  out.headers.delete('content-length');
  const etag = out.headers.get('etag');
  if (etag && !etag.startsWith('W/')) out.headers.set('etag', `W/${etag}`);
  return out;
}

/** start the map read for a request that may need it (a page in its brand's folders, a sitemap) */
export function alternatesFor(request, env, ctx) {
  const url = new URL(request.url);
  const site = brandHost(env, url.hostname);
  if (request.method !== 'GET' || !site) return null;
  if (url.pathname !== '/sitemap.xml' && !(folderOf(site.prefix).test(url.pathname) && !/\.[a-z0-9]+$/i.test(url.pathname))) return null;
  return languageRows(env, ctx, url.pathname === '/sitemap.xml' ? 2000 : budgetOf(env), site.brand);
}
