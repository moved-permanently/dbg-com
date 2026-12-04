/**
 * The pure parts of the German Eurex pair list (order 141, groundwork for the German import):
 * our site path of a www.eurex.com page by the Eurex importer's own rule, the German version www
 * names for an English page (its hreflang="de", else the "Deutsch" link of its language switch),
 * the German pages of www's main navigation and the German-only ones among them.
 * Tests: test/eurex-de-pairs.test.mjs.
 */
import { sanitizePath } from '../importer/lib/paths.js';
import { PATH_ALIASES, removedOnWww } from '../importer/transformers/eurex-cleanup.js';

export const WWW = 'https://www.eurex.com';
const HOST = 'www.eurex.com';

/**
 * the site path of a www.eurex.com page, as tools/importer/import-eurex.js makes it: the trailing
 * slash and .html off, its alias where it has one, else sanitizePath (lowercase, other characters
 * to dashes); the same for /ex-de as for /ex-en. null for what is no URL or path.
 */
export function eurexSitePath(value) {
  let url;
  try {
    url = new URL(value, String(value).startsWith('/') ? WWW : undefined);
  } catch {
    return null;
  }
  const raw = url.pathname.replace(/\/$/, '').replace(/\.html?$/, '');
  return PATH_ALIASES[raw] || sanitizePath(raw === '' ? '/index' : raw);
}

const absolute = (href) => {
  try {
    const url = new URL(href, WWW);
    return url.hostname === HOST && /^\/ex-de(\/|$)/.test(url.pathname) ? `${WWW}${url.pathname.replace(/\/$/, '')}` : null;
  } catch {
    return null;
  }
};
const isHome = (url, lang) => new RegExp(`^/ex-${lang}/?$`).test(new URL(url).pathname);

/**
 * the German version www names for the English page at enUrl: { url, via: 'hreflang' | 'switch' }
 * or null. A link to the German home from any other page is www's fallback, not a twin.
 */
export function germanVersion(html, enUrl) {
  const text = String(html || '');
  const tag = [...text.matchAll(/<link\b[^>]*\bhreflang="de"[^>]*>/gi)].map(([t]) => /\bhref="([^"]+)"/i.exec(t)?.[1]).find(Boolean);
  const link = [...text.matchAll(/<a\b[^>]*class="language-link"[^>]*href="([^"]+)"[^>]*>\s*Deutsch\s*<\/a>/gi)].map((m) => m[1])[0];
  const found = [[tag, 'hreflang'], [link, 'switch']].map(([href, via]) => [href && absolute(href), via]).find(([u]) => u);
  if (!found) return null;
  const [url, via] = found;
  if (isHome(url, 'de') && !isHome(enUrl, 'en')) return null;
  return { url, via };
}

/**
 * the German pages of www's desktop main navigation (the header up to its language navigation;
 * the mobile copy after it is the same): absolute, once each, in order; the home and English
 * links left out
 */
export function mainNavLinks(html) {
  const text = String(html || '');
  const start = text.indexOf('<header');
  const end = text.indexOf('language-navigation-outer-container', start);
  const nav = text.slice(Math.max(0, start), end > 0 ? end : undefined);
  const seen = new Set();
  return [...nav.matchAll(/<a\b[^>]*href="([^"]+)"/gi)].map((m) => absolute(m[1]))
    .filter((u) => u && !isHome(u, 'de') && !seen.has(u) && seen.add(u));
}

const key = (url) => new URL(url).pathname.replace(/\/$/, '').toLowerCase();

/** the navigation pages that are no English page's German twin with us: [{ wwwDe, exDe }] */
export function germanOnlyNav(navUrls, pairs) {
  const twins = new Set(pairs.filter((p) => p.wwwDe).map((p) => key(p.wwwDe)));
  // a page www removed (order 201: /ex-de/ressourcen/Media) is no German page of ours
  return navUrls.filter((u) => !twins.has(key(u)) && !removedOnWww(u)).map((u) => ({ wwwDe: u, exDe: eurexSitePath(u) }));
}

/** one entry of pairs.json */
export const pairEntry = (exEn, wwwEn, german) => {
  // a German version www removed (order 201) is no twin
  const g = german && !removedOnWww(german.url) ? german : null;
  return {
    exEn, wwwEn, wwwDe: g?.url ?? null, exDe: g ? eurexSitePath(g.url) : null, via: g?.via ?? null,
  };
};

/** www answered what stops the run (blocked or rate limited) */
export const stopStatus = (status) => status === 403 || status === 429;
