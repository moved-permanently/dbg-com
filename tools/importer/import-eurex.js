/* eslint-disable */
/* global WebImporter */
/**
 * Import script for the Eurex English pages (www.eurex.com/ex-en/...) into the dbg-eurex site.
 * Maps the source components onto existing dbg-com blocks (see page-templates.json and parsers/).
 * Every page gets the page metadata `Theme: eurex` (body.eurex scopes the Eurex look).
 * Bundle: aem-import-bundle.sh --importjs tools/importer/import-eurex.js
 */

import breadcrumbParser from './parsers/eurex-breadcrumb.js';
import stageParser from './parsers/eurex-stage.js';
import subNavigationParser from './parsers/eurex-sub-navigation.js';
import productHeaderParser from './parsers/eurex-product-header.js';
import { productSearch, circulars } from './parsers/eurex-data-placeholders.js';
import footerTeaserParser from './parsers/eurex-footer-teaser.js';
import tabsParser from './parsers/eurex-tabs.js';
import cardGroupParser from './parsers/eurex-card-group.js';
import cardRowParser from './parsers/eurex-card-row.js';
import chartParser from './parsers/eurex-chart.js';
import textBoxParser from './parsers/eurex-text-box.js';
import resourceHubParser from './parsers/eurex-resource-hub.js';
import homeBandParser from './parsers/eurex-home-band.js';
import chartPairParser from './parsers/eurex-chart-pair.js';
import textColumnsParser from './parsers/eurex-text-columns.js';
import tocParser from './parsers/eurex-toc.js';
import tabsAsideParser from './parsers/eurex-tabs-aside.js';
import contactGridParser from './parsers/eurex-contact-grid.js';
import linkListPairParser from './parsers/eurex-linklist-pair.js';
import accordionPairParser from './parsers/eurex-accordion-pair.js';
import {
  block as blockTable, hasOrderBook, importLang, pictureSide, snapshotLine,
} from './parsers/eurex-utils.js';
import {
  accordions, newsList, linkList, picture, topline,
} from './parsers/eurex-misc.js';
import cleanupTransformer, {
  PATH_ALIASES, finishPage, pageHeading, pageDescription, contentLanguage, altLanguage,
} from './transformers/eurex-cleanup.js';

const PAGE_TEMPLATE = {
  name: 'eurex',
  blocks: [
    { name: 'eurex-breadcrumb', instances: ['.breadcrumb.breadcrumb-bg'] },
    { name: 'eurex-stage', instances: ['.dbx-stage-module'] },
    { name: 'eurex-home-band', instances: ['.dbx-container-screen'] },
    { name: 'eurex-sub-navigation', instances: ['.tabs-for-deeper-level-outer-container'] },
    { name: 'eurex-product-header', instances: ['.dbx-product-header'] },
    { name: 'eurex-product-search', instances: ['.product-overview-search-container'] },
    { name: 'eurex-circulars', instances: ['.on-site-search'] },
    { name: 'eurex-topline', instances: ['.dbx-tagline-date'] },
    { name: 'eurex-footer-teaser', instances: ['.dbx-footer-teaser'] },
    { name: 'eurex-text-box', instances: ['.dbx-row-equalized:has(> [class*="dbx-col-xl-8"] .dbx-richtext h1):has(> [class*="dbx-col-xl-4"] :is(aside.dbx-linklist, .dbx-card))'] },
    { name: 'eurex-resource-hub', instances: ['.resource-hub-collection'] },
    { name: 'eurex-chart-pair', instances: ['.dbx-row-equalized:has(> [class*="dbx-col"]:nth-child(1) .dbx-chart):has(> [class*="dbx-col"]:nth-child(2) .dbx-chart)'] },
    // two link lists side by side (Margin calculators, TRF)
    // two half columns of accordions (F7 MiFID FAQ): their own section, style accordion-columns
    // (that both columns hold an accordion is checked in the parser); not in tabs (order 193: the
    // Frankfurt 2023 agenda's parallel streams in its Day 1 / Day 2 tabs were claimed first, so the
    // tabs were not converted and both days lay open): the tabs take their accordions
    { name: 'eurex-accordion-pair', instances: ['.dbx-row-equalized:has(> [class*="dbx-col-xl-6"] .dbx-accordion):not(.dbx-tabs .dbx-row-equalized)'] },
    { name: 'eurex-linklist-pair', instances: [':is(.dbx-row, .dbx-row-equalized):has(> [class*="dbx-col-xl-6"]:first-child > aside.dbx-linklist):has(> [class*="dbx-col-xl-6"]:nth-child(2):last-child > aside.dbx-linklist)'] },
    // www's contact grid (contact entries in xl-4 / xl-6 columns, often inside rich text)
    // (:has() cannot nest: that every column holds entries is checked in the parser)
    { name: 'eurex-contact-grid', instances: ['.dbx-row-equalized:has(> [class*="dbx-col-xl-"]:not([class*="dbx-col-xl-12"]) :is(.dbx-search-result, .teasable-search-result-container .search-result-contactIntro)):not(:has(.dbx-card, aside, table, .dbx-tabs, .dbx-accordion, .dbx-chart, figure, .dbx-news-list, .on-site-search))'] },
    // in-page tabs beside a link list (home: Prices beside Products)
    { name: 'eurex-tabs-aside', instances: ['.dbx-row-equalized:has(> [class*="dbx-col-xl-8"] .dbx-tabs):has(> [class*="dbx-col-xl-4"] aside.dbx-linklist)'] },
    // two half columns of rich text only (Repo, Sustainability); not the contact pairs
    { name: 'eurex-text-columns', instances: ['.dbx-row-equalized:has(> [class*="dbx-col-xl-6"]:first-child .dbx-richtext):has(> [class*="dbx-col-xl-6"]:nth-child(2):last-child .dbx-richtext):not(:has(.dbx-search-result, .dbx-card, table, .dbx-tabs, .dbx-accordion, aside.dbx-linklist, .dbx-chart, .tableOfContents, figure, .dbx-row-equalized))'] },
    { name: 'eurex-tabs', instances: ['.dbx-tabs'] },
    { name: 'eurex-card-group', instances: ['section.dbx-card-group'] },
    { name: 'eurex-card-row', instances: ['.dbx-row-equalized:has(.dbx-card):not(:has(.dbx-richtext, .dbx-tabs, .dbx-chart, .dbx-card-group, .dbx-row-equalized .dbx-richtext))'] },
    { name: 'eurex-chart', instances: ['.dbx-chart'] },
    { name: 'eurex-accordion', instances: ['.dbx-accordion'] },
    { name: 'eurex-toc', instances: ['.dbx-linklist.tableOfContents'] },
    { name: 'eurex-news-list', instances: ['aside.dbx-news-list'] },
    { name: 'eurex-link-list', instances: ['aside.dbx-linklist'] },
    { name: 'eurex-picture', instances: ['figure.dbx-picture'] },
    { name: 'eurex-card', instances: ['.dbx-card'] },
  ],
};

const parsers = {
  'eurex-breadcrumb': breadcrumbParser,
  'eurex-stage': stageParser,
  'eurex-home-band': homeBandParser,
  'eurex-sub-navigation': subNavigationParser,
  'eurex-product-header': productHeaderParser,
  'eurex-product-search': productSearch,
  'eurex-circulars': circulars,
  'eurex-topline': topline,
  'eurex-footer-teaser': footerTeaserParser,
  'eurex-text-box': textBoxParser,
  'eurex-resource-hub': resourceHubParser,
  'eurex-chart-pair': chartPairParser,
  'eurex-linklist-pair': linkListPairParser,
  'eurex-accordion-pair': accordionPairParser,
  'eurex-contact-grid': contactGridParser,
  'eurex-tabs-aside': tabsAsideParser,
  'eurex-text-columns': textColumnsParser,
  'eurex-tabs': tabsParser,
  'eurex-card-group': cardGroupParser,
  'eurex-card-row': cardRowParser,
  'eurex-chart': chartParser,
  'eurex-accordion': accordions,
  'eurex-toc': tocParser,
  'eurex-news-list': newsList,
  'eurex-link-list': linkList,
  'eurex-picture': picture,
  'eurex-card': cardRowParser,
};

const sectionTransformers = [];
const fragmentTransformers = [];
const lateTransformers = [...sectionTransformers, ...fragmentTransformers];
const correctionTransformers = [];
const transformers = [cleanupTransformer, ...lateTransformers, ...correctionTransformers];
const earlyTransformers = transformers.filter((fn) => !lateTransformers.includes(fn));
const CATALOG = Boolean(PAGE_TEMPLATE.pageCleanup || PAGE_TEMPLATE.blocks.some((b) => b.pageInstances));

function executeTransformers(hookName, element, payload, list = transformers) {
  const enhancedPayload = { ...payload, template: payload.params?.targets?.template || PAGE_TEMPLATE };
  list.forEach((fn) => {
    try { fn(hookName, element, enhancedPayload); } catch (e) { console.error(`Transformer failed at ${hookName}:`, e); }
  });
}

function findBlocksOnPage(document, template, url) {
  const pageBlocks = [];
  const pageKey = (u) => {
    try { const { origin, pathname } = new URL(u); return `${origin}${pathname.replace(/\/$/, '')}`; } catch { return u; }
  };
  const key = pageKey(url);
  const claim = (blockDef, selector) => {
    let matches = [];
    try { matches = document.querySelectorAll(selector); } catch { return; }
    matches.forEach((element) => {
      if (pageBlocks.some((b) => b.element === element || b.element.contains(element) || element.contains(b.element))) return;
      pageBlocks.push({ name: blockDef.name, selector, element });
    });
  };
  template.blocks.forEach((blockDef) => {
    const entry = Object.entries(blockDef.pageInstances || {}).find(([u]) => pageKey(u) === key);
    (entry ? entry[1] : []).forEach((selector) => claim(blockDef, selector));
  });
  template.blocks.forEach((blockDef) => (blockDef.instances || []).forEach((selector) => claim(blockDef, selector)));
  return pageBlocks;
}

function markPageTargets(payload) {
  const { document, params } = payload;
  executeTransformers('beforeTransform', document.body, payload, earlyTransformers);
  const blocks = findBlocksOnPage(document, PAGE_TEMPLATE, params.originalURL).map(({ name, selector, element }, i) => {
    element.setAttribute('data-excat-block', String(i));
    return { name, selector };
  });
  const sections = (PAGE_TEMPLATE.sections || []).map((section, i) => {
    const target = (section.selector || []).map((s) => { try { return document.querySelector(s); } catch { return null; } }).find(Boolean);
    if (!target) return section;
    target.setAttribute('data-excat-section', String(i));
    return { ...section, selector: [`[data-excat-section="${i}"]`] };
  });
  params.targets = { blocks, template: { ...PAGE_TEMPLATE, sections } };
}

/** page metadata: the default rule (title, description, image) plus Theme: eurex */
/**
 * Theme eurex on every page; Template search-results on the pages whose list comes from the
 * source's search app (product, member, contact, document and news lists): the navy header band
 * and the result cards in styles/eurex.css
 */
function addTheme(main, document, searchResults = false) {
  const rows = [['Theme', 'eurex'], ...(searchResults ? [['Template', 'search-results']] : [])];
  const meta = [...main.querySelectorAll('table')].find((t) => /^metadata$/i.test((t.querySelector('tr') || {}).textContent?.trim() || ''));
  if (meta) {
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      row.forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
      (meta.querySelector('tbody') || meta).append(tr);
    });
  } else {
    main.append(WebImporter.Blocks.getMetadataBlock(document, Object.fromEntries(rows)));
  }
}

/** blocks whose text never describes the page: navigation, settings, the shared promos */
const NO_DESCRIPTION_BLOCK = /^(breadcrumb|sub-navigation|metadata|section metadata|teaser \(shapes)/i;
const blockName = (table) => ((table.querySelector('tr') || {}).textContent || '').trim();

/**
 * a Description row for a page www gives none (order 169): its own first real text, or for a
 * pure result list its title and list type (pageDescription); none when there is nothing to say
 */
function addDescription(main, document, lang) {
  const meta = [...main.querySelectorAll('table')].find((t) => /^metadata$/i.test(blockName(t)));
  if (!meta) return;
  const rows = [...meta.querySelectorAll('tr')];
  const has = rows.find((tr) => /^description$/i.test((tr.children[0] || {}).textContent?.trim() || ''));
  if (has && (has.children[1] || {}).textContent?.trim()) return;
  const outermost = (el) => {
    let t = el.closest('table');
    while (t && t.parentElement && t.parentElement.closest('table')) t = t.parentElement.closest('table');
    return t;
  };
  // result and contact lists: their cards name the list, their text never describes the page
  const LIST = /^teaser-grid \(.*\b(results|contact)\b/i;
  const skip = (el) => {
    const t = outermost(el);
    return !!t && (t === meta || NO_DESCRIPTION_BLOCK.test(blockName(t)) || LIST.test(blockName(t)));
  };
  // a line break is a space (the imprint's address, "investment firm.<br>Since 2025")
  const textOf = (el) => {
    const d = document.createElement('div');
    d.innerHTML = el.innerHTML.replace(/<br\s*\/?>/gi, ' ');
    return d.textContent;
  };
  const texts = [...main.querySelectorAll('p, li')].filter((el) => !skip(el)).map(textOf);
  const lists = [...main.querySelectorAll('table')].filter((t) => LIST.test(blockName(t)));
  const cards = lists.flatMap((t) => [...t.querySelectorAll('h2, h3')].map((h) => h.textContent));
  // the cards' category line ("Produkte | EURO STOXX® …", "Veranstaltung | Belgien | …", "Kontakt")
  const labels = lists.flatMap((t) => [...t.querySelectorAll('td > p:first-child')].map((p) => p.textContent.split('|')[0]));
  const lines = lists.flatMap((t) => [...t.querySelectorAll('td p')].map((p) => p.textContent));
  const h1 = main.querySelector('h1');
  const description = pageDescription({
    lang, title: h1 ? h1.textContent : pageHeading(document.title), texts, cards, labels, lines,
  });
  if (!description) return;
  if (has) { has.children[1].textContent = description; return; }
  const tr = document.createElement('tr');
  ['Description', description].forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
  const titleRow = rows.find((r) => /^title$/i.test((r.children[0] || {}).textContent?.trim() || ''));
  if (titleRow) titleRow.after(tr); else (meta.querySelector('tbody') || meta).append(tr);
}

/** a Content Language row when www's language is not the folder's (the Taiwanese pages, zh-TW) */
function addContentLanguage(main, document, path) {
  const value = contentLanguage(document.documentElement.getAttribute('lang'), path);
  const meta = [...main.querySelectorAll('table')].find((t) => /^metadata$/i.test(blockName(t)));
  if (!value || !meta) return;
  const tr = document.createElement('tr');
  ['Content Language', value].forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
  (meta.querySelector('tbody') || meta).append(tr);
}

export default {
  preprocess: (payload) => {
    // whether the www page has the full order book fragment (its noscript iframe), read before
    // the cleanup removes noscript: a product page with it gets the futures-prices block
    payload.params.orderBook = hasOrderBook(payload.document.documentElement.innerHTML);
    if (CATALOG) markPageTargets(payload);
  },
  transform: (payload) => {
    const { document, url, params } = payload;
    const main = document.body;
    params.fragments = [];
    params.searchResults = false;
    // the page language by its www folder (order 137: /ex-de German): the importer's own words
    params.lang = importLang(params.originalURL || url);
    params.pricesAsOf = snapshotLine(params.lang);
    if (params.orderBook === undefined) params.orderBook = hasOrderBook(document.documentElement.innerHTML);

    if (!params.targets) markPageTargets(payload);
    const pageBlocks = params.targets.blocks
      .map((block, i) => ({ ...block, element: document.querySelector(`[data-excat-block="${i}"]`) }))
      .filter((block) => block.element);
    executeTransformers('beforeTransform', main, { ...payload, pageBlocks }, lateTransformers);
    // pictures www floats beside their text (F7 vendors' logos, Reference data API: a floated
    // figure or div.image followed by a paragraph of text): marked here, their section gets the
    // style picture-beside-text below. www floats its full-width diagrams too (T7, readiness
    // timelines), but a heading, table or nothing follows them; pictures in tabs, accordions and
    // cards are left to those blocks
    const textAfter = (el) => {
      let n = el.nextElementSibling;
      while (n && !n.textContent.trim() && !n.querySelector('img')) n = n.nextElementSibling;
      const para = n && (n.matches('p') ? n : n.matches('div') && n.querySelector(':scope > p'));
      return !!para && !para.matches('[class*="p--heading"]') && para.textContent.trim().length >= 60;
    };
    main.querySelectorAll('figure[class*="float--"] img, div.image[class*="float--"] img').forEach((img) => {
      const fig = img.closest('[class*="float--"]');
      if (!pictureSide(fig.className) || fig.closest('.dbx-tabs__tab-panel, .dbx-accordion, .dbx-card')) return;
      const box = fig.matches('div') ? fig : (fig.closest('p') || fig);
      if (textAfter(box)) img.setAttribute('data-ema-beside', '');
    });

    pageBlocks.forEach((block) => {
      if (!main.contains(block.element)) return;
      const parser = parsers[block.name];
      if (!parser) return;
      try { parser(block.element, { document, url, params }); } catch (e) { console.error(`Failed to parse ${block.name} (${block.selector}):`, e); }
    });

    executeTransformers('afterTransform', main, payload);

    // one Section Metadata (style picture-beside-text) per section that keeps such a picture in its
    // default content (not inside a block: Management Boards' portraits stay in their accordion),
    // placed before the section's closing rule
    const sectionsDone = new Set();
    [...main.querySelectorAll('img[data-ema-beside]')].forEach((img) => {
      img.removeAttribute('data-ema-beside');
      if (img.closest('table')) return;
      const end = [...main.querySelectorAll('hr')].find((h) => img.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) || 'end';
      if (sectionsDone.has(end)) return;
      sectionsDone.add(end);
      const meta = blockTable(document, 'Section Metadata', [['style', 'picture-beside-text']]);
      if (end === 'end') main.append(meta); else end.before(meta);
    });

    main.appendChild(document.createElement('hr'));
    WebImporter.rules.createMetadata(main, document);
    addTheme(main, document, !!params.searchResults);
    addDescription(main, document, params.lang);
    addContentLanguage(main, document, new URL(params.originalURL).pathname.toLowerCase());
    // the pictures' words in the page's language (order 183): the content language where it is
    // not the folder's (the Taiwanese pages), else the page language
    const altLang = altLanguage(document.documentElement.getAttribute('lang'), params.originalURL);
    WebImporter.rules.transformBackgroundImages(main, document);
    WebImporter.rules.adjustImageUrls(main, url, params.originalURL);
    finishPage(document, main, altLang); // images the rules above made (background images) get their DA copies
    // one h1 per page: a source page without any (Rules & Regs, Corporate actions, Product search)
    // gets its title as h1, after the breadcrumb and sub-navigation like the other pages
    if (!main.querySelector('h1')) {
      const text = pageHeading(document.title);
      if (text) {
        const h1 = document.createElement('h1');
        h1.textContent = text;
        const NAV = new RegExp('^(breadcrumb|sub-navigation)', 'i');
        const navs = [...main.querySelectorAll('table')]
          .filter((t) => NAV.test((t.querySelector('th, td') || {}).textContent || ''));
        if (navs.length) navs[navs.length - 1].after(h1); else main.prepend(h1);
        // the headings below were settled without an h1 (Corporate actions kept its card h3s,
        // Lighthouse heading-order): settle them again under the new h1
        finishPage(document, main, altLang);
      }
    }

    params.fragments.forEach(({ element }) => {
      executeTransformers('afterTransform', element, payload, earlyTransformers);
      WebImporter.rules.transformBackgroundImages(element, document);
      WebImporter.rules.adjustImageUrls(element, url, params.originalURL);
      finishPage(document, element, altLang);
    });

    const rawPath = new URL(params.originalURL).pathname
      .replace(/\/$/, '')
      .replace(/\.html?$/, '');
    const path = PATH_ALIASES[rawPath] || WebImporter.FileUtils.sanitizePath(rawPath === '' ? '/index' : rawPath);

    return [{
      element: main,
      path,
      report: { title: document.title, template: PAGE_TEMPLATE.name, blocks: pageBlocks.map((b) => b.name) },
    }, ...params.fragments];
  },
};
