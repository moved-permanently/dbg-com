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
  // order 2: level-1 landing pages (Clear has none under /ex-en/), News Center, FGBL, ODAX
  '/ex-en/trade',
  '/ex-en/data',
  '/ex-en/support',
  '/ex-en/find/news-center',
  '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-Bund-Futures-137298',
  '/ex-en/markets/idx/dax/DAX-Options-139884',
  // order 28: markets overviews, trading pages, the Find landing and Contact us
  '/ex-en/markets/idx',
  '/ex-en/markets/idx/stx',
  '/ex-en/markets/int',
  '/ex-en/markets/equ',
  '/ex-en/markets/vol',
  '/ex-en/markets/fx',
  '/ex-en/trade/trading-hours',
  '/ex-en/trade/transaction-fees',
  '/ex-en/trade/trading-calendar/holiday-regulations',
  '/ex-en/trade/exchange-membership',
  '/ex-en/find',
  '/ex-en/find/contact-us',
  // order 48: the www.eurex.com pages the showcase links to most (nav and home first)
  '/ex-en/markets/idx/trf',
  '/ex-en/markets/idx/equity-index-esg',
  '/ex-en/markets/idx/msci',
  '/ex-en/find/contact-us/hotlines',
  '/ex-en/markets/eurex-repo',
  '/ex-en/markets/idx/country',
  '/ex-en/markets/idx/daily-opt',
  '/ex-en/markets/idx/ftse',
  '/ex-en/markets/idx/micro-product-suite',
  '/ex-en/markets/idx/mini-dax',
  '/ex-en/markets/idx/qis-index-futures',
  '/ex-en/rules-regs/eurex-rules-regulations',
  '/ex-en/find/asia-markets-hub',
];

/** source pages imported under another path: the source's site search is /ex-en/find/search */
export const PATH_ALIASES = {
  '/ex-en/search/2432!search': '/ex-en/find/search',
};

/** www.eurex.com pages that moved: the old address answers 404 */
const MOVED = {
  '/ex-en/rules-regs/eurex-rules-regulations/03.-Contract-Specifications-53644':
    '/ex-en/rules-regs/eurex-rules-regulations/03.-Contract-Specifications-4347288',
};

/**
 * Heading levels as an outline: a heading is at most one level below its parent (the nearest
 * earlier heading with a lower original level); headings of the same original level under the
 * same parent stay siblings. The first level is kept as it is.
 */
export function outlineLevels(levels) {
  const stack = [];
  return levels.map((orig) => {
    while (stack.length && stack[stack.length - 1].orig >= orig) stack.pop();
    const parent = stack[stack.length - 1];
    const level = parent ? Math.min(orig, parent.level + 1) : orig;
    stack.push({ orig, level });
    return level;
  });
}

export function rewriteHref(href) {
  if (!href || /^(mailto:|tel:|#|javascript:)/i.test(href)) return href;
  let u;
  try { u = new URL(href, SOURCE); } catch (e) { return href; }
  if (u.host !== 'www.eurex.com' && u.host !== 'eurex.com') return href;
  if (MOVED[u.pathname]) u.pathname = MOVED[u.pathname];
  const path = u.pathname.replace(/\/$/, '') || '/';
  if (PATH_ALIASES[path] && !u.search) return `${PATH_ALIASES[path]}${u.hash}`;
  const hit = IMPORTED.find((p) => p.toLowerCase() === path.toLowerCase());
  if (hit && !u.search) return `${hit.toLowerCase()}${u.hash}`;
  return `${SOURCE}${u.pathname}${u.search}${u.hash}`;
}

/**
 * A www.eurex.com image URL with a filename the Edge Delivery media pipeline accepts: the blob
 * path (/resource/blob/<id>/<hash>/data/) identifies the image, the filename after it is free,
 * so spaces, colons and brackets become hyphens. Other hosts are returned unchanged.
 */
export function safeImageUrl(src) {
  let u;
  try { u = new URL(src, SOURCE); } catch (e) { return src; }
  if (u.host !== 'www.eurex.com' || !/^\/resource\/blob\//.test(u.pathname)) return src;
  const parts = u.pathname.split('/');
  const file = decodeURIComponent(parts.pop());
  const dot = file.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ''];
  const clean = stem.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'image';
  return `${u.origin}${[...parts, `${clean}${ext.toLowerCase()}`].join('/')}`;
}

/**
 * Source images the Edge Delivery preview could not ingest (interlaced PNGs; a 5 MB PNG and a 2.3 MB
 * EXIF JPEG): re-encoded copies were uploaded once to DA (dbg-eurex /ex-en/media/), keyed by the
 * source blob id.
 */
const DA_MEDIA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const IMAGE_OVERRIDES = {
  2264514: `${DA_MEDIA}/eurex-asset-classes.png`,
  2264234: `${DA_MEDIA}/eurex-corporate-overview.png`,
  2264338: `${DA_MEDIA}/eurex-newsletter-bridge.jpg`,
  5097742: `${DA_MEDIA}/eurex-eu-bonds-cliffs.jpg`,
  // fetched only now and then by the preview (three retries needed in orders 1, 13 and 25)
  5042242: `${DA_MEDIA}/eurex-region-in-focus-americas.png`,
  // 5.9 MB interlaced PNG (Exchange membership stage): above the preview's image limit
  2263016: `${DA_MEDIA}/eurex-exchange-membership.jpg`,
  // order 48: a 3.5 MB EXIF JPEG (Asia Markets Hub) and two 4 MB interlaced PNG video thumbnails
  // (TRF), re-encoded as JPEG
  5615244: `${DA_MEDIA}/eurex-japanese-ssf-ssdf.jpg`,
  2849812: `${DA_MEDIA}/eurex-trf-why-thumbnail.jpg`,
  2849814: `${DA_MEDIA}/eurex-trf-usage-thumbnail.jpg`,
  // order 51: every other image of the batch-4 documents. The preview fetches www.eurex.com images
  // again on every preview and www.eurex.com refuses some of those fetches (Beyond the Trade on
  // /ex-en: about:error after three previews, the same bytes were accepted before), so they come
  // from DA media copies: baseline JPEG q85 (PNG for the logo and diagrams), at most 1920 px
  1950916: `${DA_MEDIA}/eurex-20200422-trf-part1-thumbnail.jpg`,
  2244558: `${DA_MEDIA}/eurex-repo-connecting-bridge.jpg`,
  2244570: `${DA_MEDIA}/eurex-trf-flower.jpg`,
  2244572: `${DA_MEDIA}/eurex-fx-glow-worms.jpg`,
  2247108: `${DA_MEDIA}/eurex-dbg-logo.png`,
  2260722: `${DA_MEDIA}/eurex-w203-dax-price-movement.png`,
  2262818: `${DA_MEDIA}/eurex-w49-thx-trading-phases.png`,
  2263022: `${DA_MEDIA}/eurex-interest-rates-polar-light.jpg`,
  2264372: `${DA_MEDIA}/eurex-dax-circle.jpg`,
  2284176: `${DA_MEDIA}/eurex-thumbnail-trf-part-2-video.jpg`,
  2284202: `${DA_MEDIA}/eurex-thumbnail-trf-part-3-video.jpg`,
  2337220: `${DA_MEDIA}/eurex-msci-purple-rain.jpg`,
  2370850: `${DA_MEDIA}/eurex-w24-2-fx-options-2.jpg`,
  2551592: `${DA_MEDIA}/eurex-general-useage-street-in-forest.jpg`,
  2554878: `${DA_MEDIA}/eurex-ftse-cactus.jpg`,
  2754382: `${DA_MEDIA}/eurex-honeycomb-focus-day.jpg`,
  2831896: `${DA_MEDIA}/eurex-stir-green-corals.jpg`,
  2877278: `${DA_MEDIA}/eurex-20211213-trf-evolution-thumbnail.jpg`,
  3843252: `${DA_MEDIA}/eurex-partnership-blow-ball-cropped.jpg`,
  3941886: `${DA_MEDIA}/eurex-esg-index-derivatives-bubbles.jpg`,
  4674014: `${DA_MEDIA}/eurex-qis-index-futures-sunset.jpg`,
  4745788: `${DA_MEDIA}/eurex-beyond-the-trade-estx50-options.jpg`,
  5617646: `${DA_MEDIA}/eurex-water-visual-darker.jpg`,
  5660228: `${DA_MEDIA}/eurex-global-markets-asian-perspective.jpg`,
  5745374: `${DA_MEDIA}/eurex-waterfall-otc-clear-teaser.jpg`,
  5746252: `${DA_MEDIA}/eurex-daily-options-beach-basic.jpg`,
};

/** the source id of a www.eurex.com image: /resource/blob/<id>/… and cropped /resource/image/<id>/… */
export function imageId(src) {
  return (String(src || '').match(/\/resource\/(?:blob|image)\/(\d+)\//) || [])[1] || '';
}

/** an image's address in the documents: its DA media copy if it has one, else the cleaned www one */
export function imageSrc(src) {
  return IMAGE_OVERRIDES[imageId(src)] || safeImageUrl(src);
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
      'header.header', '.dbx-footer-main', '.dbx-footer-nav', '.dbx-card--footer-logo', '#cookiescript_injected', '[id^="cookiescript"]', '.dbx-toolbar',
      '.dbx-eurex-status-box', '.dbx-print-btns', '.dbx-print-share', '.dbx-image-lightbox',
      '.consent-layover', '.accept-cookies-link-container', '.htmlBox',
      // the header's search overlays go with the header; the homepage band's product search
      // field (.dbx-container-screen) is kept for eurex-home-band
      'header .search-container--product-groups', 'noscript', 'iframe', 'link', 'style',
    ]);
    // TradingView widget with its fake <h1>Price Chart</h1>
    element.querySelectorAll('h1.prices-chart-header-style').forEach((h) => (h.closest('.container') || h).remove());
    // third-party data promos in rich text (Quantitative Brokers roll charts): links into an
    // external app laid out in nested tables; not part of the showcase
    element.querySelectorAll('.dbx-richtext').forEach((rt) => {
      if (rt.querySelector('a[href*="rolltracker.quantitativebrokers.com"]') && /roll charts/i.test(rt.textContent)) rt.remove();
    });
    // tables inside table cells (layout grids): keep their content, drop the inner table
    element.querySelectorAll('table table').forEach((inner) => {
      const box = document.createElement('div');
      inner.querySelectorAll('td, th').forEach((c) => box.append(...c.childNodes));
      inner.replaceWith(box);
    });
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
    // heading levels without gaps (an h3 card title right after the page h1 becomes an h2)
    const heads = [...element.querySelectorAll('h1, h2, h3, h4, h5, h6')];
    outlineLevels(heads.map((h) => +h.tagName[1])).forEach((level, i) => {
      const h = heads[i];
      if (+h.tagName[1] === level) return;
      const n = document.createElement(`h${level}`);
      [...h.attributes].forEach((a) => n.setAttribute(a.name, a.value));
      n.append(...h.childNodes);
      h.replaceWith(n);
    });
    element.querySelectorAll('img[src]').forEach((img) => img.setAttribute('src', imageSrc(img.getAttribute('src'))));
    // links without text or image (download icons repeated next to a named link) have no name
    element.querySelectorAll('a').forEach((a) => {
      if (!txt(a) && !a.querySelector('img, picture')) a.remove();
    });
    // empty paragraphs left by the rich text editor
    element.querySelectorAll('p').forEach((p) => { if (!txt(p) && !p.querySelector('img, picture')) p.remove(); });
  }
}
