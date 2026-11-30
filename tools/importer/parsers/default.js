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

const CLEAN_ATTRS = ['class', 'style', 'id', 'width', 'height', 'align', 'valign', 'border', 'cellpadding', 'cellspacing'];
function clean(node) {
  const c = node.cloneNode(true);
  [c, ...c.querySelectorAll('*')].forEach((n) => CLEAN_ATTRS.forEach((a) => n.removeAttribute(a)));
  return c;
}

function cellContent(td, document) {
  const div = document.createElement('div');
  // the German pages carry no images in table cells (company logos are dropped)
  td = td.cloneNode(true);
  td.querySelectorAll('img, picture').forEach((i) => (i.closest('p') && !i.closest('p').textContent.trim() ? i.closest('p') : i).remove());
  const ps = [...td.children].filter((n) => n.tagName === 'P');
  if (ps.length === 1 && td.children.length === 1) div.append(...[...clean(ps[0]).childNodes]);
  else div.append(...[...clean(td).childNodes]);
  return div;
}

export function tableBlock(table, document) {
  const rows = [...table.querySelectorAll(':scope > tbody > tr, :scope > thead > tr, :scope > tr')];
  const cells = rows.map((tr) => [...tr.children].map((td) => cellContent(td, document)));
  const variants = [];
  const blue = rows[0] ? [...rows[0].children].findIndex((td) => td.classList.contains('dbagRefreshTableCellLightBlue')) : -1;
  if (blue >= 0) variants.push(`col-blue-${blue + 1}`);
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
      if (tag === 'BLOCKQUOTE') {
        const ps = [...el.querySelectorAll('p')];
        const pic = document.createElement('div');
        const body = document.createElement('div');
        ps.forEach((p) => (p.querySelector('img') && !text(p) ? pic : body).append(clean(p)));
        quotes.push([pic, body]);
        return;
      }
      if (tag === 'TABLE') { out.push(tableBlock(el, document)); return; }
      if (el.matches('.teaser-lightbox, .lightbox-container')) { out.push(lightboxBlock(el, document)); return; }
      // mixed content: a div with its own text (and maybe a floated image) -> lightbox image + paragraph
      if (tag === 'DIV' && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
        el.querySelectorAll(':scope > div.image').forEach((im) => { out.push(lightboxBlock(im, document)); });
        const p = document.createElement('p');
        [...clean(el).childNodes].forEach((n) => { if (!(n.nodeType === 1 && /^(P|DIV)$/.test(n.tagName))) p.append(n); });
        if (text(p)) out.push(p);
        return;
      }
      if (tag === 'DIV' && text(el) && ![...el.children].some((c) => /^(P|DIV|UL|OL|TABLE|H[1-6]|BLOCKQUOTE|SECTION)$/.test(c.tagName))) {
        const p = document.createElement('p'); p.append(...[...clean(el).childNodes]); out.push(p); return;
      }
      if (el.matches('.accordion-navigation-container')) { out.push(...accordionNodes(el, document)); return; }
      if (el.matches('.furtherInformation-outer-container')) { out.push(document.createElement('hr'), furtherBlock(el, document)); return; }
      if (/^(P|H[1-6]|UL|OL|BLOCKQUOTE)$/.test(tag)) {
        if (!text(el) && !el.querySelector('img')) return;
        const level = (/\bp--heading-(\d)\b/.exec(el.className || '') || [])[1];
        if (tag === 'P' && level === '2' && headings) {
          const h = document.createElement(`h${level}`);
          h.append(...[...clean(el).childNodes]);
          out.push(h);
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

function topline(el, document) {
  const cell = document.createElement('div');
  [...el.querySelectorAll('p')].forEach((p) => { if (text(p)) { const n = document.createElement('p'); n.textContent = text(p); cell.append(n); } });
  return WebImporter.Blocks.createBlock(document, { name: 'topline', cells: [[cell]] });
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
  container.querySelectorAll('.row-with-description').forEach((row) => {
    const hl = row.querySelector('.text-highlight');
    if (hl) out.push(highlight(hl, document));
    else out.push(...flow(row, document, { headings: false }));
  });
  container.querySelectorAll('.row-with-picture .lightbox-container').forEach((l) => { if (!l.closest('.detailText')) out.push(lightboxBlock(l, document)); });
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
    const next = element.nextElementSibling;
    if (next?.matches('.eurex-document-teaser-container') && !next.querySelector('.teaser-lightbox')) {
      out.push(...article(next, document));
      next.replaceChildren();
    }
  } else {
    out.push(...article(element, document));
  }
  element.replaceWith(...out);
}
