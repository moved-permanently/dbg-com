/**
 * www.eurex.com's German main navigation (order 142, groundwork for the German import): the tree
 * of its desktop header (top entries in www's order, each fly-out's sections and their links: three
 * levels) and each link mapped to our /ex-de path: from pairs.json for the German twin of one of
 * our /ex-en pages, by the importer's slug rule for a German-only page (with its www URL and
 * englishTwin false); a link outside /ex-de (Clear goes to the English page) kept as it is.
 * Tests: test/eurex-de-nav.test.mjs.
 */
import { WWW, eurexSitePath } from './pairs-core.mjs';
import { removedOnWww } from '../importer/transformers/eurex-cleanup.js';

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ',
};
const text = (s) => String(s || '').replace(/&(#?\w+);/g, (all, e) => ENTITIES[e] ?? all).replace(/\s+/g, ' ').trim();
const absolute = (href) => {
  try {
    const url = new URL(href, WWW);
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  } catch {
    return null;
  }
};

/** the navigation tree: [{ label, href, children: [{ label, href, children: [{ label, href, children: [] }] }] }] */
export function germanNavTree(html) {
  const h = String(html || '');
  const start = h.indexOf('main-navigation-header-points-container');
  const end = h.indexOf('main-navigation-tools', start);
  if (start < 0 || end < 0) return [];
  const flyouts = [...h.matchAll(/data-sub-navigation-points="(\d+)"/g)];
  const flyout = (id) => {
    const i = flyouts.findIndex((m) => m[1] === id);
    if (i < 0) return '';
    return h.slice(flyouts[i].index, flyouts[i + 1]?.index ?? h.length);
  };
  const sections = (part) => [...part.matchAll(/<a class="sub-navigation-point"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<div class="sub-sub-navigation-points-container">([\s\S]*?)<\/div>/g)]
    .map(([, href, label, inner]) => ({
      label: text(label),
      href: absolute(href),
      children: [...inner.matchAll(/<a class="sub-sub-navigation-point"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
        .map(([, h2, l2]) => ({ label: text(l2), href: absolute(h2), children: [] })),
    }));
  return [...h.slice(start, end).matchAll(/<(button|a)\b([^>]*class="main-navigation-point[^"]*"[^>]*)>\s*<p>([\s\S]*?)<\/p>/g)]
    .map(([, tag, attrs, label]) => {
      const id = /data-main-navigation-point="(\d+)"/.exec(attrs)?.[1];
      const href = tag === 'a' ? absolute(/href="([^"]+)"/.exec(attrs)?.[1]) : null;
      return { label: text(label), href, children: id ? sections(flyout(id)) : [] };
    });
}

const key = (url) => new URL(url).pathname.replace(/\/$/, '').toLowerCase();
const isGerman = (url) => url && new URL(url).hostname === 'www.eurex.com' && /^\/ex-de(\/|$)/.test(new URL(url).pathname);

/** each node with our paths: { label, wwwDe, exDe, exEn, englishTwin, [link], children } */
export function mapNav(tree, pages) {
  const twins = new Map(pages.filter((p) => p.wwwDe).map((p) => [key(p.wwwDe), p]));
  const node = (n) => {
    // a page www removed (order 201) is no entry of ours
    if (n.href && isGerman(n.href) && removedOnWww(n.href)) return null;
    const children = (n.children || []).map(node).filter(Boolean);
    if (!n.href) {
      return {
        label: n.label, wwwDe: null, exDe: null, exEn: null, englishTwin: null, children,
      };
    }
    if (!isGerman(n.href)) {
      return {
        label: n.label, wwwDe: null, exDe: null, exEn: null, englishTwin: null, link: n.href, children,
      };
    }
    const twin = twins.get(key(n.href));
    return {
      label: n.label,
      wwwDe: n.href,
      exDe: twin ? twin.exDe : eurexSitePath(n.href),
      exEn: twin ? twin.exEn : null,
      englishTwin: Boolean(twin),
      children,
    };
  };
  return tree.map(node).filter(Boolean);
}

/** { top, links (German pages), mappedToTwins, germanOnly, otherLinks } */
export function navCounts(nav) {
  const all = [];
  const walk = (nodes) => nodes.forEach((n) => { all.push(n); walk(n.children); });
  walk(nav);
  return {
    top: nav.length,
    links: all.filter((n) => n.wwwDe).length,
    mappedToTwins: all.filter((n) => n.englishTwin === true).length,
    germanOnly: all.filter((n) => n.englishTwin === false).length,
    otherLinks: all.filter((n) => n.link).length,
  };
}
