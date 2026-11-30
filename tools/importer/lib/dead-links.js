/*
 * Dead links to group and partner sites in the showcase's German content, and what replaces them
 * (order 22, checked with curl on 30 Nov 2026): a live page for the same thing, or '' when there
 * is none (the link is removed, its text stays). Used by the page import (import-dbg-page.js),
 * so a re-import does not bring them back, and by the one-off DA fix. Unit tests:
 * test/importer-dead-links.test.mjs.
 */

const WWW = 'https://www.deutsche-boerse.com/dbg-de/ueber-uns/kontakt';
const LP = `${WWW}/Lieferantenportal`;

/* keys: origin + path (exact case, no trailing slash) + query */
const FIXES = {
  // the supplier portal lives on www with a capital L; its former subpages are tabs of it now
  [`${WWW}/lieferantenportal`]: LP,
  [`${WWW}/lieferantenportal/allgemeine-einkaufsbedingungen`]: `${LP}/Allgemeine-Einkaufsbedingungen`,
  [`${WWW}/lieferantenportal/elektronische-rechnungsstellung`]: `${LP}/Elektronische-Rechnungsstellung`,
  [`${WWW}/lieferantenportal/nachhaltigkeit`]: `${LP}/Nachhaltigkeit`,
  // company history: Prisma's page moved; Qontigo is part of STOXX (same slugs on stoxx.com)
  'https://www.eurex.com/ec-en/services/margining/eurex-clearing-prisma/Eurex-Clearing-Prisma-26898':
    'https://www.eurex.com/ec-en/services/margining/eurex-clearing-prisma',
  'https://qontigo.com/products/dax-50-esg-de': 'https://stoxx.com/index/daxesg/',
  'https://qontigo.com/products/dax-50-esg-en': 'https://stoxx.com/index/daxesg/',
  'https://qontigo.com/qontigo-launches-modern-stoxx-multifactor-indices-to-underlie-ishares-etfs-managed-by-blackrock':
    'https://stoxx.com/qontigo-launches-modern-stoxx-multifactor-indices-to-underlie-ishares-etfs-managed-by-blackrock/',
  'https://qontigo.com/qontigo-launches-stoxx-usa-etf-industry-index-and-licenses-it-to-kiwoom':
    'https://stoxx.com/qontigo-launches-stoxx-usa-etf-industry-index-and-licenses-it-to-kiwoom/',
  // no current page: Clearstream's CASCADE page, the DAXglobal search (the host times out)
  'https://www.clearstream.com/clearstream-en/securities-services/connectivity-1-/cascade': '',
  'https://www.dax-indices.com/discovery-search?searchTerm=daxglobal': '',
};

function key(href) {
  let url;
  try {
    url = new URL(href);
  } catch (e) {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  return `${url.origin.toLowerCase()}${path}${url.search}`;
}

/** the new address of a dead link, '' to remove the link (keep its text), null to keep it */
export function fixDeadLink(href) {
  const k = href ? key(String(href)) : null;
  return k && Object.prototype.hasOwnProperty.call(FIXES, k) ? FIXES[k] : null;
}

const ENTITIES = {
  '&reg;': '®', '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'",
};
const textOf = (html) => html.replace(/<[^>]+>/g, '')
  .replace(/&(reg|amp|nbsp|quot|#39);/g, (m) => ENTITIES[m]).replace(/\s+/g, ' ').trim();

/** the HTML with dead links retargeted or unwrapped; changes = [{ from, to, text }] */
export function fixDeadLinks(html) {
  const changes = [];
  const out = String(html).replace(/<a\b([^>]*?)href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (all, pre, href, post, inner) => {
    const from = href.replaceAll('&amp;', '&');
    const to = fixDeadLink(from);
    if (to === null) return all;
    changes.push({ from, to, text: textOf(inner) });
    if (to === '') return inner;
    return `<a${pre}href="${to.replaceAll('&', '&amp;')}"${post}>${inner}</a>`;
  });
  return { html: out, changes };
}
