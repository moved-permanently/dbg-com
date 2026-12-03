/* eslint-disable */
/* shared helpers of the dbg parsers */
import { altText } from '../lib/alt-text.js';
export const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');

/** a clean <img> for a www image (lazy images carry the real URL in data-src) */
export function image(img, document) {
  if (!img) return null;
  const src = [img.getAttribute('data-src'), img.getAttribute('src')].find((s) => s && !s.startsWith('data:'));
  if (!src) return null;
  const out = document.createElement('img');
  out.src = src;
  // a file name or www's placeholder is no alt text (lib/alt-text.js, orders 178 and 194); written
  // alts are given over the whole page at the end (import-dbg-page.js, lib/picture-alts.js)
  out.alt = altText(img.getAttribute('alt'));
  return out;
}

export function link(a, document, label) {
  const l = document.createElement('a');
  l.href = a.getAttribute('href');
  l.textContent = label ?? text(a);
  return l;
}

/** <p><strong><a>CTA</a></strong></p> as the German pages author buttons */
export function cta(a, document) {
  const p = document.createElement('p');
  const s = document.createElement('strong');
  s.append(link(a, document));
  p.append(s);
  return p;
}

/** the rich text of a www .detailText / .paragraph area as clean default content */
export function richText(root, document) {
  if (!root) return [];
  const out = [];
  const clean = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('[class], [style], [id]').forEach((n) => { n.removeAttribute('class'); n.removeAttribute('style'); n.removeAttribute('id'); });
    c.removeAttribute('class'); c.removeAttribute('style'); c.removeAttribute('id');
    return c;
  };
  root.querySelectorAll(':scope p, :scope h2, :scope h3, :scope h4, :scope ul, :scope ol, :scope table').forEach((el) => {
    if (el.parentElement.closest('ul, ol, table, p')) return;
    if (!text(el) && !el.querySelector('img')) return;
    out.push(clean(el));
  });
  return out;
}

const INLINE = new Set(['A', 'STRONG', 'B', 'EM', 'I', 'SPAN', 'SUP', 'SUB', 'BR', 'ABBR', 'CODE']);

/**
 * A block inside a www .teaser-content wrapper (grid-item > teaser-content > teaser-innerContent:
 * Volontariat "Du hast Fragen?" above a contact, AGM 2026 the note under the speeches): the
 * wrapper's own title (h2.teaser-title) and its loose text, which no block claims. Returns the
 * nodes to put before and after the block; a wrapper gives them once.
 */
export function wrapperParts(element, document) {
  const none = { before: [], after: [] };
  const wrap = element.closest('.teaser-content');
  const inner = wrap?.querySelector(':scope > .teaser-innerContent');
  if (!wrap || !inner || !inner.contains(element) || wrap.hasAttribute('data-dbg-wrap')) return none;
  if (wrap.parentElement?.closest('.teaserBox, .magazine-item, .contact-block, .teaser-content')) return none;
  wrap.setAttribute('data-dbg-wrap', '');
  const before = []; const after = [];
  const title = text(wrap.querySelector(':scope > .teaser-title'));
  if (title) { const h = document.createElement('h2'); h.textContent = title; before.push(h); }
  // the loose text of the container holding the block, as paragraphs before and after it
  const container = [...inner.children].find((c) => c.contains(element)) || inner;
  let side = before;
  let p = null;
  const flush = () => { if (p && p.textContent.trim()) side.push(p); p = null; };
  [...container.childNodes].forEach((n) => {
    if (n.nodeType === 1 && n.contains(element)) { flush(); side = after; return; }
    if (n.nodeType === 3 || (n.nodeType === 1 && INLINE.has(n.tagName))) {
      if (!p) p = document.createElement('p');
      p.append(n.cloneNode(true));
      return;
    }
    flush();
    if (n.nodeType === 1 && n.tagName === 'P' && text(n)) { const c = document.createElement('p'); c.append(...[...n.cloneNode(true).childNodes]); side.push(c); }
  });
  flush();
  return { before, after };
}
