/* eslint-disable */
/* global WebImporter */
/*
 * Import script for www.deutsche-boerse.com pages (German /dbg-de and English /dbg-en) into the
 * content model of the showcase's German pages: one section per block, metadata last.
 * Blocks come from PAGE_TEMPLATE (tools/importer/page-template.js, mirrored in
 * page-templates.json): each block's instances are CSS selectors; an element is claimed once, in
 * page order, never inside one already claimed. Everything not claimed is dropped.
 * Links into the imported set become site paths, other www links stay absolute; images stay on
 * their www URLs here and get their DA copies in tools/importer/dev/localize-media.mjs.
 */
import cleanupTransformer from './transformers/dbg-cleanup.js';
import PAGE_TEMPLATE from './page-template.js';
import parsers from './parsers/index.js';
import PAGES from './data/dbg-pages.js';
import DE_PATHS from './data/dbg-de-paths.js';
import { firstTabPath } from './lib/first-tabs.js';
import {
  sanitizePath, localPath, WWW, blobId,
} from './lib/paths.js';
import { fixDeadLink } from './lib/dead-links.js';
import { decodeEntities, metaText } from './lib/text.js';
import { pageTitle } from './lib/page-title.js';
import { claimParts } from './lib/claim-parts.js';
import { pictureAlt } from './lib/picture-alts.js';
import { weakAltKind } from './lib/weak-alt.js';
import { altText } from './lib/alt-text.js';
import { blankLine } from './lib/cell-lines.js';
import { emptyLabelLines } from './lib/labels.js';
import { componentKind, lineBeforeLabel } from './lib/table-spacing.js';
import { headingLevels, titleFirst } from './lib/headings.js';
import { oneH1 } from './lib/one-h1.js';
import { breakAfterAccordion, nextKind } from './lib/accordion-end.js';
import { GROUP_END } from './parsers/accordion.js';
import { pageMeta, articleTemplate, legalTemplate } from './lib/pagemeta.js';
import { shareImage } from './lib/shareimage.js';
import { listFor } from './lib/lists.js';
import { resultPages, mergeHits } from './lib/glossary.js';
import { pageHits } from './parsers/glossary.js';

const transformers = [cleanupTransformer];

function executeTransformers(hookName, element, payload) {
  transformers.forEach((fn) => {
    try { fn(hookName, element, payload); } catch (e) { console.error(`Transformer failed at ${hookName}:`, e); }
  });
}

function findBlocksOnPage(document) {
  const claimed = [];
  PAGE_TEMPLATE.blocks.forEach((block) => {
    (block.instances || []).forEach((selector) => {
      let found = [];
      try { found = [...document.querySelectorAll(selector)]; } catch (e) { console.warn(`bad selector ${selector}`); }
      found.forEach((element) => {
        // a text container holding an element claimed before gives its other parts (lib/claim-parts.js,
        // order 192: the derivatives market page's intro beside its in-page tabs)
        claimParts(element, claimed.map((c) => c.element), { descend: block.name === 'default', part: (c) => c.matches('.row-with-description') })
          .forEach((part) => claimed.push({ name: block.name, element: part }));
      });
    });
  });
  return claimed.sort((a, b) => (a.element.compareDocumentPosition(b.element) & 4 ? -1 : 1));
}

function importedSet(path) {
  if (path.startsWith('/dbg-de')) return new Set(DE_PATHS);
  return new Set(PAGES.pages.map((p) => p.en).filter(Boolean));
}

function localizeLinks(root, set, url) {
  root.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href');
    if (/^(mailto|tel|javascript):/i.test(href) || href.startsWith('#') || /^\/media(-da)?\//.test(href)) return;
    // dead links (tools/importer/lib/dead-links.js): to the live page, or unlinked with their text
    let absolute = null;
    try { absolute = new URL(href, url).href; } catch (e) { /* keep */ }
    const fixed = fixDeadLink(absolute);
    if (fixed === '') {
      a.replaceWith(...a.childNodes);
      return;
    }
    if (fixed) {
      a.setAttribute('href', fixed);
      return;
    }
    // a www first tab the showcase keeps at its tab page's address (lib/first-tabs.js, order 159)
    const local = localPath(href, set, url) || firstTabPath(href, url);
    if (local) a.setAttribute('href', local);
    else {
      try { a.setAttribute('href', new URL(href, url).href); } catch (e) { /* keep */ }
    }
  });
}

function metadataBlock(document, path, features, { content, url, links } = {}) {
  const meta = {};
  const og = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const title = og || document.querySelector('title')?.textContent || '';
  // www sends some values encoded twice (Markets &amp;amp; Services)
  // a page www titles with the name of the section it hangs under takes its h1 (lib/page-title.js,
  // order 171b: the board CVs are titled Aufsichtsrat)
  const named = pageTitle({
    title: decodeEntities(title.trim()),
    h1: content?.querySelector('h1')?.textContent,
    path,
    ...links,
  });
  if (named) meta.Title = named;
  // none when www sends only whitespace: the page then takes its first paragraph (order 131)
  const desc = metaText(document.querySelector('meta[name="description"]')?.getAttribute('content'));
  if (desc) meta.Description = desc;
  // the share image, named so Edge Delivery does not pick a linked www photo (order 103)
  const image = shareImage({
    og: document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
    links: [...(content || document).querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
    url: url || `https://www.deutsche-boerse.com${path}`,
  });
  if (image) {
    const img = document.createElement('img');
    img.src = image;
    meta.Image = img;
  }
  const page = PAGES.pages.find((p) => p.en === path || p.de === path);
  // a new page has no German twin to copy its rows from: lib/pagemeta.js
  if (page?.meta === 'auto') Object.assign(meta, pageMeta(path, features));
  else Object.assign(meta, page?.meta || {});
  // explainers and insights: the template article (lib/pagemeta.js, order 148)
  if (!meta.Template && articleTemplate(path)) meta.Template = articleTemplate(path);
  // the legal pages: the template legal next to their own (lib/pagemeta.js, order 152)
  if (legalTemplate(path) && !String(meta.Template || '').includes(legalTemplate(path))) {
    meta.Template = meta.Template ? `${meta.Template}, ${legalTemplate(path)}` : legalTemplate(path);
  }
  return WebImporter.Blocks.getMetadataBlock(document, meta);
}

export default {
  // the calendar app's events are JSON in the page; in a live browser the app may consume it first, so
  // onLoad (awaited by run-bulk-import) re-reads it from the page's own HTML when the script is gone
  // the charts (dbx-chart) load their values from a chartbox URL: kept on the element as JSON
  onLoad: async ({ document }) => {
    // an image map's areas are in the picture's own pixels: keep its natural size (order 143)
    document.querySelectorAll('.dynamic-image-map img[data-areas]').forEach((img) => {
      if (img.naturalWidth) img.setAttribute('data-dbg-natural', `${img.naturalWidth} x ${img.naturalHeight}`);
    });
    // the glossary shows 20 terms per page: every result page of its search list, as JSON
    const list = document.querySelector('[data-module="m15-search-list"]:has(form[action*="-article/"])');
    const action = list?.querySelector('form[action*="-article/"]')?.getAttribute('action');
    if (list && action && !list.hasAttribute('data-dbg-glossary')) {
      const pages = [pageHits(list)];
      const count = resultPages(list.querySelector('.hits-sl-result-count')?.textContent, 20);
      const Parser = document.defaultView.DOMParser;
      for (let i = 1; i < count; i += 1) {
        try {
          const url = new URL(`${action}?query=&sort=sTitle+asc&hitsPerPage=20&pageNum=${i}`, document.location.href);
          // eslint-disable-next-line no-await-in-loop
          const html = await (await fetch(url)).text();
          pages.push(pageHits(new Parser().parseFromString(html, 'text/html')));
        } catch (e) { /* a page less */ }
      }
      list.setAttribute('data-dbg-glossary', JSON.stringify(mergeHits(pages)));
    }
    for (const chart of document.querySelectorAll('.dbx-chart[data-js-chart-path]:not([data-dbg-chart])')) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const resp = await fetch(new URL(chart.getAttribute('data-js-chart-path'), document.location.href));
        // eslint-disable-next-line no-await-in-loop
        if (resp.ok) chart.setAttribute('data-dbg-chart', await resp.text());
      } catch (e) { /* no chart data */ }
    }
    const app = document.querySelector('[data-module="app02-calendar-app"]');
    if (!app || app.hasAttribute('data-dbg-calendar')) return;
    const json = app.querySelector('script[type="application/json"]');
    if (json) { app.setAttribute('data-dbg-calendar', json.textContent); return; }
    try {
      const html = await (await fetch(document.location.href)).text();
      const start = html.indexOf('data-js-id="calendar-app-data">');
      if (start < 0) return;
      const from = html.indexOf('>', start) + 1;
      const end = html.indexOf('</script>', from);
      if (end > from) app.setAttribute('data-dbg-calendar', html.slice(from, end));
    } catch (e) { /* no calendar data */ }
  },
  // the importer removes <script> before transform: keep the calendar app's JSON data on its element
  preprocess: ({ document }) => {
    // an empty paragraph inside a table cell is an empty line on www (More Logins): the importer
    // drops empty elements before transform, a zero-width space keeps it (lib/cell-lines.js, order 140)
    document.querySelectorAll('table td p, table th p').forEach((p) => {
      if (blankLine({ text: p.textContent, media: !!p.querySelector('img, picture') }) && p.closest('td, th').textContent.trim()) p.textContent = '\u200b';
    });
    // an empty label (a www p--heading-1/2/3 holding only a break) keeps its height as empty lines
    // (lib/labels.js, order 168): marked here, as the importer drops empty elements before transform
    // As the older spacing rules see the page (lib/table-spacing.js): the importer drops empty
    // labels, so a component holding only one is an empty component there; a label is one with text.
    const comp = (e) => (e?.matches('div.paragraph') ? e : null);
    const kind = (e) => componentKind(e ? { text: e.textContent, media: !!e.querySelector('img, table, iframe, video') } : null);
    // every label's context first, then the marks (a mark makes its component non-empty)
    [...document.querySelectorAll('p[class*="p--heading-"]')].map((p) => {
      const own = p.closest('div.paragraph');
      const sole = !!own && !own.textContent.trim() && !own.querySelector('img, table, iframe, video');
      let afterTable = false; let lineBefore = false;
      if (sole) {
        let back = own.previousElementSibling;
        while (back && !back.matches('div.paragraph') && !back.textContent.trim() && !back.querySelector('img, table')) back = back.previousElementSibling;
        afterTable = !!comp(back)?.querySelector('table');
        const prev = comp(own.previousElementSibling);
        const next = comp(own.nextElementSibling);
        const label = next?.querySelector(':scope > div > p.p--heading-2:first-child, :scope > p.p--heading-2:first-child');
        lineBefore = lineBeforeLabel({
          prev: kind(prev), prevTable: !!prev?.querySelector('table'), empty: true, nextLabel: !!label && !!label.textContent.trim(),
        });
      }
      const inText = !!p.closest('.detailText, .accordion-content') && !p.closest('.contact-big-teaser, .contact-block, .teaser-content, table');
      return [p, emptyLabelLines(p.className, p.innerHTML, { inText, afterTable, lineBefore })];
    }).forEach(([p, lines]) => {
      if (lines) { p.setAttribute('data-dbg-empty-label', String(lines)); p.textContent = '\u200b'; }
    });
    // the cookie tool renders its cookie list into a box of the privacy text (script
    // data-cookiescriptreport): a widget of the tool, not page content (the German pages have none)
    document.querySelectorAll('.htmlBox').forEach((box) => {
      if (box.querySelector('script[data-cookiescriptreport]')) box.remove();
    });
    document.querySelectorAll('[data-module="app02-calendar-app"]').forEach((app) => {
      const json = app.querySelector('script[type="application/json"]');
      if (json && !app.hasAttribute('data-dbg-calendar')) app.setAttribute('data-dbg-calendar', json.textContent);
    });
  },
  transform: (payload) => {
    const { document, url, params } = payload;
    const source = params?.originalURL || url;
    const path = sanitizePath(new URL(source).pathname);
    const main = document.body;
    // the breadcrumb ancestors and the navigation's entries, before the transformers drop the header
    // (the page's title: lib/page-title.js, order 171b)
    const entry = (a) => ({ label: a.textContent, href: a.getAttribute('href') });
    const links = {
      crumbs: [...document.querySelectorAll('.breadcrumb-brick__item:not([data-js-breadcrumb-dots]) a, li[data-js-breadcrumb-element] a')].map(entry),
      nav: [...document.querySelectorAll('#main-navigation a, .fly-out-outer-container a')].map(entry),
    };
    // what the www page starts with, before the parsers replace it (metadata of new pages)
    const features = {
      stage: Boolean(document.querySelector('section.dbg-headline-content-section div.stage-module, [data-module="m01-stage"]')),
      landing: Boolean(document.querySelector('.row-one-slot .magazine-item')) && !document.querySelector('.eurex-document-teaser-container .detailText'),
    };
    // the explainer and insight articles: their lead and grey boxes are text-highlight and info-box
    main.setAttribute('data-dbg-lang', path.startsWith('/dbg-en') ? 'en' : 'de');
    main.setAttribute('data-dbg-path', path);
    // page tabs (each tab a page of its own): the labels in its panel are h3 (lib/labels.js)
    if (document.querySelector('[data-module="pe14-tabs"] [data-tab-url]')) main.setAttribute('data-dbg-pagetabs', '');
    // a legal page: its p--heading-2 labels sit under the p--heading-1 parts (lib/labels.js, order 152)
    if (legalTemplate(path)) main.setAttribute('data-dbg-legal', '');
    // the four IR announcement lists wait for their live sources (lib/lists.js): no frozen entries, also
    // not the year-by-year accordions some of them carry (managers' transactions)
    if (listFor(path).pending) document.querySelectorAll('.accordion-navigation-container').forEach((n) => n.remove());
    if (/^\/dbg-(de|en)\/media\/news-stories\/(explainers|news-stories-insights)\//.test(path)) main.setAttribute('data-dbg-article', '');
    executeTransformers('beforeTransform', main, payload);

    const out = document.createElement('div');
    findBlocksOnPage(document).forEach(({ name, element }) => {
      const parser = parsers[name];
      if (!parser) { console.warn(`no parser for ${name}`); return; }
      // a parser earlier in the page may have taken this element's content (siblings it absorbs)
      if (!element.isConnected || (!element.textContent.trim() && !element.querySelector('img, iframe, video, [data-js-link]'))) return;
      // parse in place (parsers may read the element's siblings), then collect what it left
      // between two markers into the block's section
      const start = document.createComment('dbg-start');
      const end = document.createComment('dbg-end');
      element.before(start);
      element.after(end);
      try {
        parser(element, { document, url: source, params });
      } catch (e) {
        console.error(`Parser ${name} failed:`, e);
      }
      const holder = document.createElement('div');
      while (start.nextSibling && start.nextSibling !== end) holder.append(start.nextSibling);
      start.remove();
      end.remove();
      if (holder.textContent.trim() || holder.querySelector('img, table')) out.append(holder);
    });

    localizeLinks(out, importedSet(path), source);
    const sections = [...out.children];
    main.replaceChildren();
    // a detached result: scripts of the live page (the cookie banner injects into <body> late) cannot
    // add to it while it is converted
    const result = document.createElement('div');
    sections.forEach((s, i) => {
      if (i) result.append(document.createElement('hr'));
      result.append(...s.childNodes);
    });
    // where an accordion group ends (order 127): a section break when page text follows it in its
    // section (on www it stands outside the items; the block would adopt it), else nothing
    result.querySelectorAll(`hr[${GROUP_END}]`).forEach((m) => {
      const after = [];
      for (let n = m.nextElementSibling; n && !(n.tagName === 'HR' && !n.hasAttribute(GROUP_END)); n = n.nextElementSibling) after.push(n);
      const isAccordion = (n) => n.tagName === 'TABLE' && /^accordion\b/i.test((n.querySelector('tr > th, tr > td')?.textContent || '').trim());
      const next = nextKind(after.map((n) => ({
        text: n.textContent, accordion: isAccordion(n), block: n.tagName === 'TABLE', heading: /^H[12]$/.test(n.tagName),
      })));
      if (m.parentElement === result && breakAfterAccordion({ next })) m.removeAttribute(GROUP_END);
      else m.remove();
    });
    // one h1 a page (order 205, lib/one-h1.js): a heading further down in the running text that
    // repeats the title is dropped (one in a block, a table here, is the block's own), any further
    // h1 becomes an h2
    const all = [...result.querySelectorAll('h1, h2, h3, h4, h5, h6')];
    oneH1(all.map((h) => ({
      level: Number(h.tagName[1]), text: h.textContent, inBlock: Boolean(h.closest('table')),
    }))).forEach((what, i) => {
      if (what === 'keep') return;
      const h = all[i];
      if (what === 'drop') {
        h.remove();
        return;
      }
      const n = document.createElement(`h${what}`);
      [...h.attributes].forEach((a) => n.setAttribute(a.name, a.value));
      n.append(...h.childNodes);
      h.replaceWith(n);
    });
    // no skipped heading level (Lighthouse heading-order): an h3 right after the h1 becomes an h2
    const heads = [...result.querySelectorAll('h1, h2, h3, h4, h5, h6')];
    headingLevels(titleFirst(heads.map((h) => Number(h.tagName[1])))).forEach((level, i) => {
      const h = heads[i];
      if (Number(h.tagName[1]) === level) return;
      const n = document.createElement(`h${level}`);
      [...h.attributes].forEach((a) => n.setAttribute(a.name, a.value));
      n.append(...h.childNodes);
      h.replaceWith(n);
    });
    // a picture with a written alt keeps it where www's alt is a placeholder, in every block and in
    // running text (lib/picture-alts.js, order 192: the references pages' business areas picture)
    // order 194: www's placeholder is no alt in running text either, and a written alt is in the
    // page's language
    const lang = path.startsWith('/dbg-en') ? 'en' : 'de';
    // order 196: a weak alt (a file-name token, a generic word, a credit, the page title or the
    // heading right above repeated, the same alt on another picture of the page) counts as none
    // (lib/weak-alt.js)
    const pics = [...result.querySelectorAll('img')];
    const order = [...result.querySelectorAll('img, h1, h2, h3, h4, h5, h6')];
    const h1 = result.querySelector('h1')?.textContent.trim() || '';
    const title = document.querySelector('head title')?.textContent.trim() || '';
    const weak = pics.map((img) => {
      const alt = img.getAttribute('alt') ?? '';
      const id = blobId(img.getAttribute('src')) || img.getAttribute('src');
      const heading = order.slice(0, order.indexOf(img)).reverse().find((e) => /^H\d$/.test(e.tagName))?.textContent.trim() || '';
      const others = pics.filter((o) => (blobId(o.getAttribute('src')) || o.getAttribute('src')) !== id).map((o) => o.getAttribute('alt') || '');
      return !!weakAltKind({
        alt: altText(alt), title, h1, heading, others,
      });
    });
    pics.forEach((img, i) => {
      const alt = img.getAttribute('alt') ?? '';
      const written = pictureAlt({
        src: img.getAttribute('src'), alt, lang, weak: weak[i],
      });
      if (written !== alt) img.setAttribute('alt', written);
    });
    result.append(document.createElement('hr'));
    result.append(metadataBlock(document, path, features, { content: result, url: source, links }));
    executeTransformers('afterTransform', result, payload);
    return [{ element: result, path }];
  },
};
