/* eslint-disable */
/* global WebImporter */
/*
 * teaser-grid: a run of www .teaser-content cards (teaserStandard) -> one row per card:
 * [image |] <h3>title</h3>, its content (date tables flattened to date / entry paragraphs).
 * Variants: cols-2|3|4 from the card width (grid6Col|grid4Col|grid3Col), dated (date tables),
 * natural (images without a ratio class). The parser takes the following sibling cards along.
 */
import { text, image } from './utils.js';
import { flow } from './default.js';

const CARD = ':scope > .teaser-content';

function card(wrap, document) {
  const tc = wrap.querySelector('.teaser-content');
  const body = document.createElement('div');
  const h = document.createElement('h3');
  h.textContent = text(tc.querySelector('.teaser-title, h2, h3'));
  if (h.textContent) body.append(h);
  const inner = tc.querySelector('.teaser-innerContent') || tc;
  inner.querySelectorAll('table').forEach((table) => {
    table.querySelectorAll('tr').forEach((tr) => [...tr.children].forEach((cell) => {
      const td = cell.cloneNode(true);
      td.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
      if (!text(td)) return;
      const a = td.querySelector('a[href]');
      const p = document.createElement('p');
      if (a) { const l = document.createElement('a'); l.href = a.getAttribute('href'); l.textContent = text(a); p.append(l); } else p.textContent = text(td);
      body.append(p);
    }));
    table.remove();
  });
  flow(inner, document).forEach((n) => { if (!n.matches?.('h2.teaser-title')) body.append(n); });
  // a separate teaser image is its own cell; an image inside the rich text stays in it (then an
  // empty second cell, as the German pages have it)
  const own = [...tc.querySelectorAll('img')].find((i) => !i.closest('.teaser-innerContent'));
  const img = image(own, document);
  if (img) return [img, body];
  return body.querySelector('img') ? [body, ''] : [body];
}

export default function parse(element, { document }) {
  const wraps = [element];
  let next = element.nextElementSibling;
  while (next && next.querySelector(CARD)) { wraps.push(next); next = next.nextElementSibling; }
  // dates as the German (30.11.2026) and English (Jan 07, 2027 / 7 Jan 2027) pages write them
  const DATE = /^(\d{2}\.\d{2}\.\d{4}|[A-Z][a-z]{2} \d{1,2}, \d{4}|\d{1,2} [A-Z][a-z]{2} \d{4})$/;
  const dated = wraps.some((w) => [...w.querySelectorAll('table td')].some((td) => DATE.test(text(td))));
  const rows = wraps.map((w) => card(w, document));
  wraps.slice(1).forEach((w) => w.replaceChildren());
  const cls = String(element.className);
  const cols = /grid6Col|gridHalfCol/.test(cls) ? 'cols-2' : (/grid4Col/.test(cls) ? 'cols-3' : 'cols-4');
  const variants = [cols];
  if (dated) variants.push('dated');
  const img = element.querySelector('.teaser-content img');
  if (img && !/landscape_ratio|uncropped/.test(img.className)) variants.push('natural');
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'teaser-grid', variants, cells: rows }));
}
