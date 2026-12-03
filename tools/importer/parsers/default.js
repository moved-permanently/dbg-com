/* eslint-disable */
/* global WebImporter */
/*
 * default content of the www article area, in page order, as one section:
 *   .dbg-headline-container  -> <h1> (page title), <h2> (subheadline)
 *   the .eurex-document-teaser-container after it (claimed alone when it stands alone):
 *     .topline        -> block topline (one cell: date line, label)
 *     .text-highlight -> block text-highlight (one cell, its list or paragraphs)
 *     .detailText     -> paragraphs, headings, lists; each rich-text <table> -> block table,
 *                        variant col-blue-<n> for a light-blue column
 */
import { text } from './utils.js';
// circular on purpose: accordion uses flow() for its items, flow() hands accordions back
import { accordionNodes } from './accordion.js';
import { furtherBlock } from './further-information.js';
import { lightboxBlock } from './lightbox-image.js';
import { calendarBlock } from './financial-calendar.js';
import { videoBlock } from './video.js';
import { embeddedTeaserBlock } from './teaser-grid.js';
import { contactGridBlock } from './contact-grid.js';
import tabsParse from './tabs.js';
import { chartRows, chartVariant } from '../lib/chart.js';
import { labelContext, labelLevel } from '../lib/labels.js';
import { allBold, needsStrong } from '../lib/subhead.js';
import {
  componentKind, tableSpaced, lineBeforeLabel, emptyComponent,
} from '../lib/table-spacing.js';
import { blankLine, endsWithBreak, blankRowLine } from '../lib/cell-lines.js';
import { rowPicture } from '../lib/row-picture.js';
import { subheadlineStyle } from '../lib/subheadline.js';
import { spanCells } from '../lib/table-spans.js';
import { pictureTable } from '../lib/picture-table.js';
import { quoteCells } from '../lib/quote-row.js';
import { titleBreak } from '../lib/title-break.js';
import { keepsCellPicture, linkedPictureAlt } from '../lib/linked-picture.js';

const CLEAN_ATTRS = ['class', 'style', 'id', 'width', 'height', 'align', 'valign', 'border', 'cellpadding', 'cellspacing'];
function clean(node) {
  const c = node.cloneNode(true);
  [c, ...c.querySelectorAll('*')].forEach((n) => CLEAN_ATTRS.forEach((a) => n.removeAttribute(a)));
  return c;
}

function cellContent(td, document, { pictures = false } = {}) {
  const div = document.createElement('div');
  // the German pages carry no images in table cells (company logos are dropped), except in a table
  // of pictures (lib/picture-table.js, order 176: the annual report's key figures)
  td = td.cloneNode(true);
  // a picture that is a link's only content stays, its alt naming the link (lib/linked-picture.js,
  // order 189: the ambassadors' LinkedIn logos)
  if (!pictures) {
    td.querySelectorAll('img, picture').forEach((i) => {
      const a = i.closest('a');
      if (keepsCellPicture({ inLink: !!a, linkText: a?.textContent })) {
        (i.matches('img') ? [i] : [...i.querySelectorAll('img')]).forEach((img) => img.setAttribute('alt', linkedPictureAlt({ alt: img.getAttribute('alt'), href: a.getAttribute('href') })));
        return;
      }
      (i.closest('p') && !i.closest('p').textContent.trim() ? i.closest('p') : i).remove();
    });
  }
  // empty lines of the cell stay as empty paragraphs (lib/cell-lines.js, order 140)
  const nbsp = () => { const e = td.ownerDocument.createElement('p'); e.textContent = '\u200b'; return e; };
  [...td.children].filter((n) => n.tagName === 'P').forEach((p) => {
    if (blankLine({ text: p.textContent, media: !!p.querySelector('img, picture') })) { if (td.textContent.trim()) p.replaceWith(nbsp()); return; }
    if (endsWithBreak(p.innerHTML)) {
      while (p.lastChild && (p.lastChild.nodeName === 'BR' || (p.lastChild.nodeType === 3 && !p.lastChild.textContent.replace(/\u00a0/g, ' ').trim()))) p.lastChild.remove();
      p.after(nbsp());
    }
  });
  const ps = [...td.children].filter((n) => n.tagName === 'P');
  if (ps.length === 1 && td.children.length === 1) div.append(...[...clean(ps[0]).childNodes]);
  else div.append(...[...clean(td).childNodes]);
  return div;
}

export function tableBlock(table, document) {
  const rows = [...table.querySelectorAll(':scope > tbody > tr, :scope > thead > tr, :scope > tr')];
  // a row of blank cells that draw a line on www keeps that line (lib/cell-lines.js, order 159)
  // a cell spanning columns is followed by empty cells for them (lib/table-spans.js, order 176)
  const pictures = pictureTable(rows.map((tr) => [...tr.children].map((td) => ({ text: td.textContent, media: !!td.querySelector('img, picture') }))));
  const grid = spanCells(rows.map((tr) => [...tr.children].map((td) => Number(td.getAttribute('colspan')))));
  const cells = rows.map((tr, r) => {
    const tds = [...tr.children];
    const blank = blankRowLine(tds.map((td) => td.innerHTML));
    return grid[r].map((i) => {
      if (i !== null && !blank) return cellContent(tds[i], document, { pictures });
      const d = document.createElement('div'); if (blank) d.textContent = '\u200b'; return d;
    });
  });
  const variants = [];
  const blue = rows[0] ? [...rows[0].children].findIndex((td) => td.classList.contains('dbagRefreshTableCellLightBlue')) : -1;
  if (blue >= 0) variants.push(`col-blue-${blue + 1}`);
  // spaced when an empty paragraph component follows the table on www, not inside accordion items;
  // the 60 px to a following text component is the group style's (lib/table-spacing.js, order 131)
  const comp = table.closest('div.paragraph');
  let next = comp?.nextElementSibling;
  while (next && !next.matches('div.paragraph') && !next.textContent.trim() && !next.querySelector('img, table')) next = next.nextElementSibling;
  if (tableSpaced({
    hideHeadline: table.classList.contains('table-hide-headline'),
    inAccordion: !!table.closest('details'),
    next: componentKind(next && next.matches('div.paragraph') ? { text: next.textContent, media: !!next.querySelector('img, table, iframe, video') } : null),
  })) variants.push('spaced');
  return WebImporter.Blocks.createBlock(document, { name: 'table', variants, cells });
}

/** the rich text of a .detailText (or any) area, tables as blocks */
export function flow(root, document, { headings = true } = {}) {
  const out = [];
  if (!root) return out;
  const push = out.push.bind(out);
  // consecutive blockquotes become one block columns (quote): picture | quote text
  let quotes = [];
  const flush = () => {
    if (!quotes.length) return;
    const block = WebImporter.Blocks.createBlock(document, { name: 'columns', variants: ['quote'], cells: quotes });
    quotes = [];
    push(block);
  };
  out.push = (...nodes) => { flush(); return push(...nodes); };
  const walk = (node) => {
    [...node.children].forEach((el) => {
      const tag = el.tagName;
      // the cookie banner script fills its cookie list in after load: not page content
      if (el.matches('[id^="cookiescript"], [class^="cookiescript"], .cookiescript_fullreport')) return;
      if (tag === 'BLOCKQUOTE') {
        const ps = [...el.querySelectorAll('p')];
        const pic = document.createElement('div');
        const body = document.createElement('div');
        ps.forEach((p) => (p.querySelector('img') && !text(p) ? pic : body).append(clean(p)));
        // a quote without a portrait is one cell (lib/quote-row.js, order 178)
        quotes.push(quoteCells({ picture: pic.childNodes.length ? pic : null, text: body }));
        return;
      }
      if (tag === 'TABLE') { out.push(tableBlock(el, document)); return; }
      // an empty component between text and a label draws one empty line on www (order 159)
      if (el.matches('div.paragraph') && emptyComponent(el.innerHTML)) {
        const prev = el.previousElementSibling?.matches('div.paragraph') ? el.previousElementSibling : null;
        const next = el.nextElementSibling;
        if (lineBeforeLabel({
          prev: componentKind(prev ? { text: prev.textContent, media: !!prev.querySelector('img, table, iframe, video') } : null),
          prevTable: !!prev?.querySelector('table'),
          empty: true,
          nextLabel: !!next?.matches('div.paragraph') && !!next.querySelector(':scope > div > p.p--heading-2:first-child, :scope > p.p--heading-2:first-child'),
        })) {
          const line = document.createElement('p'); line.textContent = '\u200b'; out.push(line);
        }
        return;
      }
      // a chart with its chartbox values (onLoad): block chart (donut | stacked), one row per value
      if (el.matches('.dbx-chart')) {
        let data = null;
        try { data = JSON.parse(el.getAttribute('data-dbg-chart') || 'null'); } catch (e) { /* none */ }
        const type = el.getAttribute('data-js-type');
        const rows = chartRows(type, data, document.body.getAttribute('data-dbg-lang') || 'de');
        if (rows.length) out.push(WebImporter.Blocks.createBlock(document, { name: 'chart', variants: [chartVariant(type)], cells: rows }));
        return;
      }
      if (el.matches('[data-module="app02-calendar-app"]')) { out.push(calendarBlock(el, document)); return; }
      // tabs in running text (IMS Index): the tabs block and its panels in place, the text around them stays
      if (el.matches('[data-module="pe14-tabs"]')) {
        const holder = document.createElement('div');
        const clone = el.cloneNode(true);
        holder.append(clone);
        tabsParse(clone, { document });
        out.push(...holder.childNodes);
        return;
      }
      if (el.matches('.teaser-media-container') && el.querySelector('video[src]')) { out.push(videoBlock(el, document)); return; }
      // a titled link list in running text (presentations, reports): block further-information (links)
      if (el.matches('.teaser-links-list-and-icons-container') && el.querySelector(':scope > ul.linkList-Collection__list')) {
        const cell = document.createElement('div');
        const t = text(el.querySelector(':scope > h2, :scope > h3, :scope > h4'));
        if (t) { const h = document.createElement('h3'); h.textContent = t; cell.append(h); }
        const ul = document.createElement('ul');
        el.querySelectorAll(':scope > ul.linkList-Collection__list > li a[href]').forEach((a) => {
          const li = document.createElement('li'); const l = document.createElement('a');
          l.href = a.getAttribute('href'); l.textContent = text(a.querySelector('.link-list-title')) || text(a);
          li.append(l); ul.append(li);
        });
        cell.append(ul);
        out.push(WebImporter.Blocks.createBlock(document, { name: 'further-information', variants: ['links'], cells: [[cell]] }));
        return;
      }
      if (el.matches('.teaser-lightbox, .lightbox-container')) { out.push(lightboxBlock(el, document)); return; }
      // contact tiles in running text (Hotlines): the text around them stays
      if (el.matches('.grid-item') && el.querySelector(':scope > .contact-block.normal-contact')) { out.push(contactGridBlock(el, document)); return; }
      if (isArticle(document) && el.querySelector('.teaser-content.teaserSpecial')
        && (el.matches('.teaserBox.embeddedTeaser') || (el.matches('.grid-item') && el.querySelector(':scope > .teaser-content.teaserSpecial')))) {
        out.push(infoBox(el.querySelector('.teaser-content.teaserSpecial'), document, el.matches('.teaserBox')));
        return;
      }
      if (el.matches('.teaserBox.box:not(.furtherInformation)') && el.querySelector('.teaser-content')) { out.push(embeddedTeaserBlock([el], document)); return; }
      // mixed content: a div with its own text (and maybe a floated image) -> lightbox image + paragraph
      // (also text that is all inline elements: the quote of Strategie is <br><em>…</em> beside its image)
      const inline = (n) => (n.nodeType === 3 && n.textContent.trim())
        || (n.nodeType === 1 && /^(EM|STRONG|B|I|A|SPAN|SUP|SUB)$/.test(n.tagName) && text(n));
      if (tag === 'DIV' && [...el.childNodes].some(inline)) {
        el.querySelectorAll(':scope > div.image').forEach((im) => { out.push(lightboxBlock(im, document)); });
        // then in order: runs of inline content as a paragraph, paragraphs and nested blocks as they come
        let p = document.createElement('p');
        const flushP = () => { if (text(p)) out.push(p); p = document.createElement('p'); };
        [...el.childNodes].forEach((n) => {
          if (n.nodeType === 1 && n.matches('div.image')) return;
          if (n.nodeType === 1 && /^(P|DIV|UL|OL|TABLE|H[1-6]|BLOCKQUOTE)$/.test(n.tagName)) {
            flushP();
            const box = document.createElement('div');
            box.append(n.cloneNode(true));
            out.push(...flow(box, document, { headings }));
            return;
          }
          p.append(n.nodeType === 1 ? clean(n) : n.cloneNode(true));
        });
        flushP();
        return;
      }
      if (tag === 'DIV' && text(el) && ![...el.children].some((c) => /^(P|DIV|UL|OL|TABLE|H[1-6]|BLOCKQUOTE|SECTION)$/.test(c.tagName))) {
        const p = document.createElement('p'); p.append(...[...clean(el).childNodes]); out.push(p); return;
      }
      if (el.matches('.accordion-navigation-container')) { out.push(...accordionNodes(el, document)); return; }
      if (el.matches('.furtherInformation-outer-container')) { out.push(document.createElement('hr'), furtherBlock(el, document)); return; }
      if (/^(P|H[1-6]|UL|OL|BLOCKQUOTE)$/.test(tag)) {
        // an empty label keeps its height as empty lines (lib/labels.js, order 168); the import
        // script marks it in preprocess, before the importer drops empty elements
        if (el.hasAttribute('data-dbg-empty-label')) {
          const lines = Number(el.getAttribute('data-dbg-empty-label')) || 0;
          for (let i = 0; i < lines; i += 1) { const line = document.createElement('p'); line.textContent = '\u200b'; out.push(line); }
          return;
        }
        if (!text(el) && !el.querySelector('img')) return;
        const level = (/\bp--heading-(\d)\b/.exec(el.className || '') || [])[1];
        // p--heading-1/2 are headings; p--heading-3 stays a paragraph (made bold below)
        const asHeading = level === '1' || level === '2';
        if (tag === 'P' && asHeading && headings) {
          // p--heading-1 is an <h2>; a p--heading-2 label takes its level from its context
          // (lib/labels.js, order 123): h4 in accordion items and in-page tab panels, h3 on
          // page-tab pages and legal pages (order 152), h2 in plain content
          const tabs = el.closest('[data-module="pe14-tabs"]');
          const n = level === '2' ? labelLevel(labelContext({
            accordion: !!el.closest('details, .accordion-navigation-container, .accordion-content'),
            panel: !!tabs && !tabs.querySelector('[data-tab-url]'),
            legal: document.body.hasAttribute('data-dbg-legal'),
            pageTabs: document.body.hasAttribute('data-dbg-pagetabs'),
          })) : 2;
          const h = document.createElement(`h${n}`);
          h.append(...[...clean(el).childNodes]);
          out.push(h);
        } else if (tag === 'P' && needsStrong({
          className: el.className,
          text: text(el),
          boldTexts: [...el.querySelectorAll('strong, b')].map(text),
          linkOnly: [...el.querySelectorAll('a[href]')].map(text).join(' ') === text(el),
        })) {
          // p--heading-3 stays a paragraph, bold as www draws it (lib/subhead.js, order 127)
          const p = document.createElement('p'); const s = document.createElement('strong');
          s.append(...[...clean(el).childNodes]); p.append(s); out.push(p);
        } else out.push(clean(el));
        return;
      }
      walk(el);
    });
  };
  walk(root);
  flush();
  out.push = push;
  return out;
}

export function topline(el, document) {
  const cell = document.createElement('div');
  [...el.querySelectorAll('p')].forEach((p) => { if (text(p)) { const n = document.createElement('p'); n.textContent = text(p); cell.append(n); } });
  return WebImporter.Blocks.createBlock(document, { name: 'topline', cells: [[cell]] });
}

/** a lightbox-image block (the importer's block table, or its div once converted) -> <p><img>, else null */
export function pictureOf(node, document) {
  const isBox = node.matches?.('div.lightbox-image')
    // with or without variants: "Lightbox Image (small, natural)" (order 166)
    || (node.tagName === 'TABLE' && /^lightbox[\s-]*image(\s*\(.*\))?$/i.test(text(node.querySelector('tr > th, tr > td'))));
  if (!isBox) return null;
  const p = document.createElement('p');
  const im = node.querySelector('img');
  if (im) p.append(im);
  return p;
}

/** true on an explainer or insight article (set by the import script) */
export const isArticle = (document) => document.body.hasAttribute('data-dbg-article');

/** the grey box of an article (teaserSpecial card, embedded or not) -> info-box: title, rich text */
function infoBox(card, document, embedded) {
  const cell = document.createElement('div');
  const title = text(card.querySelector('.teaser-title'));
  if (title) { const h = document.createElement('h2'); h.textContent = title; cell.append(h); }
  flow(card.querySelector('.teaser-innerContent') || card, document).forEach((n) => {
    // no block inside the box: a floated image stays a picture paragraph
    const pic = pictureOf(n, document);
    if (pic) { if (pic.querySelector('img')) cell.append(pic); return; }
    cell.append(n);
  });
  return WebImporter.Blocks.createBlock(document, { name: 'info-box', variants: embedded ? ['embedded'] : [], cells: [[cell]] });
}

/** the lead row of an article container: text-highlight (or the bold p--heading-3 lead of an article) */
export function leadNodes(row, document) {
  if (!row) return [];
  const hl = row.querySelector('.text-highlight');
  if (hl) return [highlight(hl, document)];
  const ps = [...row.querySelectorAll('p')].filter((p) => text(p));
  // a single lead paragraph that is a heading-3 or all bold (Fortune 500)
  const bold = (p) => p.matches('.p--heading-3') || allBold(text(p), [...p.querySelectorAll('strong, b')].map(text));
  if (isArticle(document) && ps.length === 1 && bold(ps[0])) {
    const p = document.createElement('p'); const s = document.createElement('strong'); s.textContent = text(ps[0]); p.append(s);
    const cell = document.createElement('div'); cell.append(p);
    return [WebImporter.Blocks.createBlock(document, { name: 'text-highlight', cells: [[cell]] })];
  }
  return flow(row, document, { headings: false });
}

function highlight(el, document) {
  const cell = document.createElement('div');
  flow(el, document).forEach((n) => cell.append(n));
  return WebImporter.Blocks.createBlock(document, { name: 'text-highlight', cells: [[cell]] });
}

export function article(container, document) {
  const out = [];
  if (!container) return out;
  const top = container.querySelector('.topline');
  if (top && text(top)) out.push(topline(top, document));
  // the container may be the row itself: a part of a document teaser whose tabs were claimed
  // first (lib/claim-parts.js, order 192)
  const rows = container.matches('.row-with-description') ? [container] : [...container.querySelectorAll('.row-with-description')];
  rows.forEach((row) => out.push(...leadNodes(row, document)));
  // the picture beside the text, zoomable or not (lib/row-picture.js, order 140: Bildung's logo)
  container.querySelectorAll('.row-with-picture .lightbox-container, .row-with-picture .teaser-lightbox').forEach((l) => {
    const zoom = l.matches('.lightbox-container');
    if (!zoom && l.querySelector('.lightbox-container')) return; // taken as its zoom container
    if (rowPicture({ zoom, teaser: !zoom, image: !!l.querySelector('img'), inText: !!l.closest('.detailText') })) out.push(lightboxBlock(l, document));
  });
  container.querySelectorAll('.row-with-picture .detailText').forEach((d) => out.push(...flow(d, document)));
  container.querySelectorAll(':scope > .furtherInformation-outer-container').forEach((fi) => out.push(document.createElement('hr'), furtherBlock(fi, document)));
  return out;
}

export default function parse(element, { document }) {
  const out = [];
  if (element.matches('.dbg-headline-container')) {
    const h1 = text(element.querySelector('h1'));
    // the page has one <h1>: later page-title containers become <h2>
    const first = !document.body.hasAttribute('data-dbg-h1');
    if (h1) { const h = document.createElement(first ? 'h1' : 'h2'); h.textContent = h1; out.push(h); document.body.setAttribute('data-dbg-h1', ''); }
    const sub = text(element.querySelector('.subheadline'));
    if (sub) { const h = document.createElement('h2'); h.textContent = sub; out.push(h); }
    // intro text the source keeps in the headline container itself (Mediathek Audio, Börsenlexikon)
    element.querySelectorAll(':scope > div:not(.dbg-header-content)').forEach((d) => out.push(...flow(d, document)));
    const next = element.nextElementSibling;
    // take the intro container along, unless it holds blocks of their own (lightbox, tabs, profiles, contacts)
    const own = '.teaser-lightbox, [data-module="pe14-tabs"], .contact-big-teaser, .contact-block';
    if (next?.matches('.eurex-document-teaser-container') && !next.querySelector(own)) {
      const text = article(next, document);
      // a label first in the text of a title without subheadline opens its own section, so it is
      // no subheadline (lib/title-break.js, order 182)
      const first = text.find((n) => n.nodeType === 1);
      // an empty label (an empty line on www: the CVs' picture follows) is no heading
      const firstHeading = /^H[2-6]$/.test(first?.tagName || '') && !!first.textContent.replace(/\u200b/g, '').trim();
      if (titleBreak({
        title: h1, sub, firstHeading, legal: document.body.hasAttribute('data-dbg-legal'),
      })) out.push(document.createElement('hr'));
      out.push(...text);
      next.replaceChildren();
    }
    // only a subheadline (no title): its section draws it as www does (lib/subheadline.js, order 146)
    const style = subheadlineStyle({ title: h1, sub });
    if (style) out.push(WebImporter.Blocks.createBlock(document, { name: 'Section Metadata', cells: { style } }));
  } else if (element.matches('.teaser-innerContent')) {
    // a text teaser in a heading collection is running text (the key-figure tables, order 176)
    out.push(...flow(element, document));
  } else {
    out.push(...article(element, document));
  }
  element.replaceWith(...out);
}
