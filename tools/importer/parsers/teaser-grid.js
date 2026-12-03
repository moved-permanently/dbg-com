/* eslint-disable */
/* global WebImporter */
/*
 * teaser-grid: a run of www .teaser-content cards (teaserStandard) -> one row per card:
 * [image |] <h3>title</h3>, its content (date tables flattened to date / entry paragraphs).
 * Variants: cols-2|3|4 from the card width (grid6Col|grid4Col|grid3Col), dated (date tables),
 * natural (images without a ratio class). The parser takes the following sibling cards along.
 */
import { text, image } from './utils.js';
import { flow, pictureOf } from './default.js';
import { isTextBox } from '../lib/teaser-box.js';
import { naturalCards } from '../lib/teaser-natural.js';
import { listColumns, datedLines } from '../lib/teaser-lists.js';
import { ctas } from './news-list.js';

const CARD = ':scope > .teaser-content';

function card(wrap, document) {
  const tc = wrap.querySelector('.teaser-content');
  const body = document.createElement('div');
  const h = document.createElement('h3');
  const titleEl = tc.querySelector('.teaser-title, h2, h3');
  const titleLink = titleEl?.querySelector('a[href]');
  if (titleLink) { const a = document.createElement('a'); a.href = titleLink.getAttribute('href'); a.textContent = text(titleLink); h.append(a); } else h.textContent = text(titleEl);
  if (text(h)) body.append(h);
  // a card without inner content: its title is the card's own and is not repeated (order 166)
  let inner = tc.querySelector('.teaser-innerContent');
  if (!inner) { inner = tc.cloneNode(true); inner.querySelector('.teaser-title, h2, h3')?.remove(); }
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
  flow(inner, document).forEach((n) => {
    if (n.matches?.('h2.teaser-title')) return;
    // no block inside a card: a floated image of the rich text stays a picture paragraph
    const pic = pictureOf(n, document);
    if (pic) { if (pic.querySelector('img')) body.append(pic); return; }
    body.append(n);
  });
  // a separate teaser image is its own cell; an image inside the rich text stays in it (then an
  // empty second cell, as the German pages have it)
  const own = [...tc.querySelectorAll('img')].find((i) => !i.closest('.teaser-innerContent'));
  const img = image(own, document);
  if (img) return [img, body];
  return body.querySelector('img') ? [body, ''] : [body];
}

/**
 * www .teaserBox boxes (embeddedTeaser in running text or a row of their own; plain boxes) -> teaser-grid, one row
 * per card: "special inline" for the highlighted boxes (teaserSpecial), cols-1 for a single box, else
 * the card width. As the German pages have them (Strategie, Regulierung, Hinweisgeber).
 */
export function embeddedTeaserBlock(boxes, document) {
  const items = boxes.flatMap((b) => [...b.querySelectorAll('.teaser-content')].map((tc) => tc.parentElement));
  const rows = items.map((w) => card(w, document));
  // a box in running text (embeddedTeaser) is sized by its cards, a box of its own by its width
  const embedded = boxes[0].classList.contains('embeddedTeaser');
  const cls = String((embedded ? items[0] : boxes[0])?.className || '');
  const width = /grid6Col|gridHalfCol/.test(cls) ? 'cols-2' : (/grid4Col/.test(cls) ? 'cols-3' : 'cols-4');
  const variants = [embedded && rows.length === 1 ? 'cols-1' : width];
  if (boxes.some((b) => b.querySelector('.teaser-content.teaserSpecial'))) {
    variants.push('special');
    if (embedded) variants.push('inline');
    if (boxes.some((b) => b.querySelector('.teaser-content.teaserSpecial.blue'))) variants.push('blue');
  }
  return WebImporter.Blocks.createBlock(document, { name: 'teaser-grid', variants, cells: rows });
}

export default function parse(element, { document }) {
  const wraps = [element];
  let next = element.nextElementSibling;
  while (next && next.querySelector(CARD)) { wraps.push(next); next = next.nextElementSibling; }
  // a lone card without a picture of its own is rich text in a box: default content (its title as
  // <h2>, tables); a picture inside the rich text is the text's (lib/teaser-box.js, order 131)
  const only = element.querySelector('.teaser-content');
  const ownImages = only ? [...only.querySelectorAll('img')].filter((i) => !i.closest('.teaser-innerContent')).length : 0;
  if (only && isTextBox({ cards: wraps.length, ownImages })) {
    const title = text(only.querySelector('.teaser-title'));
    const h = document.createElement('h2');
    h.textContent = title;
    const content = flow(only.querySelector('.teaser-innerContent') || only, document);
    const repeats = content[0] && text(content[0]) === title; // the rich text may repeat the title
    element.replaceWith(...(title && !repeats ? [h] : []), ...content);
    return;
  }
  // dates as the German (30.11.2026) and English (Jan 07, 2027 / 7 Jan 2027) pages write them
  const DATE = /^(\d{2}\.\d{2}\.\d{4}|[A-Z][a-z]{2} \d{1,2}, \d{4}|\d{1,2} [A-Z][a-z]{2} \d{4})$/;
  const dated = wraps.some((w) => [...w.querySelectorAll('table td')].some((td) => DATE.test(text(td))));
  const rows = wraps.map((w) => card(w, document));
  wraps.slice(1).forEach((w) => w.replaceChildren());
  // www news lists under the title cards, as grid items of their own (DB1 Ventures): list i goes
  // into card i, the date above the linked entry, then the list's "all ..." link (order 166)
  const lists = [];
  while (next && next.querySelector(':scope > .teaserStandard > .outerList') && !next.querySelector(CARD)) { lists.push(next); next = next.nextElementSibling; }
  (listColumns(rows.length, lists.length) || []).forEach((c, i) => {
    const body = rows[c].filter((x) => x && x.tagName === 'DIV').pop();
    const items = [...lists[i].querySelectorAll('.outerList li.item')].map((li) => ({
      date: text(li.querySelector('.search-hit-teaser-date')),
      title: text(li.querySelector('.search-hit-download-title')) || text(li.querySelector('h2')),
      href: li.querySelector('a[href]')?.getAttribute('href'),
    }));
    datedLines(items).forEach((l) => {
      const p = document.createElement('p');
      if (l.href) { const a = document.createElement('a'); a.href = l.href; a.textContent = l.text; p.append(a); } else p.textContent = l.text;
      body.append(p);
    });
    ctas(lists[i], document).forEach((n) => body.append(n));
    lists[i].replaceChildren();
  });
  const cls = String(element.className);
  const cols = /grid6Col|gridHalfCol/.test(cls) ? 'cols-2' : (/grid4Col/.test(cls) ? 'cols-3' : 'cols-4');
  const variants = [cols];
  if (dated) variants.push('dated');
  // natural: a picture inside the card text without a ratio class (lib/teaser-natural.js, order 146)
  const images = [...element.querySelectorAll('.teaser-content img')].map((i) => ({
    ratio: /landscape_ratio|uncropped/.test(i.className), inText: Boolean(i.closest('.teaser-innerContent')),
  }));
  if (element.querySelector('.teaser-content.teaserSpecial')) variants.push('special');
  else if (naturalCards(images)) variants.push('natural');
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'teaser-grid', variants, cells: rows }));
}
