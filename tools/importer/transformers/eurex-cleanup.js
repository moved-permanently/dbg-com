/* eslint-disable */
/* global WebImporter */
/**
 * Eurex page cleanup.
 * beforeTransform: drop the chrome (header, footer, toolbar, cookie banner, market status box,
 *   print/share buttons, cookie layers, TradingView widget, LinkedIn widget, homepage product
 *   search field) and mark the source's own tables.
 * afterTransform: rich text tables -> table blocks (contact tables -> teaser-grid contact cards),
 *   p--heading-N -> headings, links to pages that are not imported -> www.eurex.com.
 */
import { block, richHeadings, tableBlock, txt } from '../parsers/eurex-utils.js';

const SOURCE = 'https://www.eurex.com';

/** source paths imported into dbg-eurex -> their Edge Delivery path (lower case, no trailing slash) */
export const IMPORTED = [
  '/ex-en',
  '/ex-en/markets',
  '/ex-en/markets/idx/dax',
  '/ex-en/markets/idx/dax/DAX-Futures-139902',
  '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives',
  '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Futures-160088',
  '/ex-en/markets/productSearch',
  '/ex-en/find/circulars',
  '/ex-en/find/circulars/circular-5789576',
  '/ex-en/rules-regs',
  '/ex-en/find/about-us',
];

export function rewriteHref(href) {
  if (!href || /^(mailto:|tel:|#|javascript:)/i.test(href)) return href;
  let u;
  try { u = new URL(href, SOURCE); } catch (e) { return href; }
  if (u.host !== 'www.eurex.com' && u.host !== 'eurex.com') return href;
  const path = u.pathname.replace(/\/$/, '') || '/';
  const hit = IMPORTED.find((p) => p.toLowerCase() === path.toLowerCase());
  if (hit && !u.search) return `${hit.toLowerCase()}${u.hash}`;
  return `${SOURCE}${u.pathname}${u.search}${u.hash}`;
}

function isContactTable(table) {
  return !!table.querySelector('a[href^="mailto:"]') && /(^|\s)T\s*\+\d/.test(txt(table));
}

function contactCards(document, table) {
  const rows = [...table.querySelectorAll('td')]
    .filter((td) => txt(td))
    .map((td) => {
      const cell = document.createElement('div');
      [...td.querySelectorAll('p')].filter((p) => txt(p)).forEach((p) => cell.append(p));
      return [cell];
    });
  return rows.length ? block(document, 'Teaser-grid (cols-4, contact)', rows) : null;
}

export default function transform(hookName, element, payload) {
  const { document } = payload;
  if (hookName === 'beforeTransform') {
    WebImporter.DOMUtils.remove(element, [
      'header.header', '.dbx-footer-main', '.dbx-footer-nav', '.dbx-card--footer-logo', '#cookiescript_injected', '.dbx-toolbar',
      '.dbx-eurex-status-box', '.dbx-print-btns', '.dbx-print-share', '.dbx-image-lightbox',
      '.consent-layover', '.accept-cookies-link-container', '.htmlBox',
      '.search-container--product-groups', 'noscript', 'iframe', 'link', 'style',
    ]);
    // TradingView widget with its fake <h1>Price Chart</h1>
    element.querySelectorAll('h1.prices-chart-header-style').forEach((h) => (h.closest('.container') || h).remove());
    element.querySelectorAll('table').forEach((t) => t.setAttribute('data-eurex-table', ''));
    // the breadcrumb's "..." overflow item
    element.querySelectorAll('.breadcrumb-brick__item.hidden').forEach((li) => li.remove());
    return;
  }
  if (hookName === 'afterTransform') {
    element.querySelectorAll('table[data-eurex-table]').forEach((t) => {
      if (t.parentElement && t.parentElement.closest('table')) return;
      const b = isContactTable(t) ? contactCards(document, t) : tableBlock(document, t);
      t.replaceWith(b || '');
    });
    richHeadings(document, element);
    element.querySelectorAll('a[href]').forEach((a) => {
      if (a.hasAttribute('data-eurex-source')) a.removeAttribute('data-eurex-source');
      else a.setAttribute('href', rewriteHref(a.getAttribute('href')));
    });
    // section breaks with nothing between them (parsers that open and close their own section)
    const walker = document.createTreeWalker(element, 5 /* elements + text */);
    let seen = true; // nothing before the first break either
    const drop = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1 && n.tagName === 'HR') { if (seen) drop.push(n); seen = true; }
      else if ((n.nodeType === 3 && n.textContent.trim()) || (n.nodeType === 1 && /^(IMG|PICTURE|TABLE)$/.test(n.tagName))) seen = false;
    }
    drop.forEach((n) => n.remove());
    // empty paragraphs left by the rich text editor
    element.querySelectorAll('p').forEach((p) => { if (!txt(p) && !p.querySelector('img, picture')) p.remove(); });
  }
}
