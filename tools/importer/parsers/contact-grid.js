/* eslint-disable */
/* global WebImporter */
/*
 * contact grid: a run of www contact tiles (.grid-item > .contact-block.normal-contact) ->
 * block teaser-grid, one row per contact: [<p>picture</p> |] name (<h3>; the highlighted address box
 * keeps it a paragraph), position or address lines, phone lines, mail and social links.
 * Variants: cols-2|3|4 from the tile width, "contact" with the highlighted address box (teaserSpecial),
 * otherwise "contact person".
 */
import { text, image, wrapperParts } from './utils.js';

function para(document, node) {
  const p = document.createElement('p');
  const a = node.matches?.('a[href]') ? node : node.querySelector?.('a[href]');
  if (a) { const l = document.createElement('a'); l.href = a.getAttribute('href'); l.textContent = text(a); p.append(l); } else p.textContent = text(node);
  return p;
}

function contact(block, document) {
  const body = document.createElement('div');
  const special = block.classList.contains('teaserSpecial');
  const title = text(block.querySelector('.teaser-content-title'));
  const named = text(block.querySelector('.teaser-content-name'));
  // a tile with both: the title ("Kontakt") above the name (Regulierung), as the German pages have it
  if (title && named && !special) { const t = document.createElement('p'); t.textContent = title; body.append(t); }
  const name = named || title;
  if (name) { const n = document.createElement(special ? 'p' : 'h3'); n.textContent = name; body.append(n); }
  block.querySelectorAll('.teaser-content-subTitle, .teaser-content-department, .teaser-icon-location p, .teaser-icon-location > :not(p)').forEach((x) => { if (text(x)) body.append(para(document, x)); });
  const loc = block.querySelector('.teaser-icon-location');
  if (loc && !loc.querySelector('p, div') && text(loc)) body.append(para(document, loc));
  block.querySelectorAll('.teaser-icon-tel_fax_time, .teaser-icon-socialLink, .teaser-icon-link').forEach((x) => { if (text(x)) body.append(para(document, x)); });
  const pic = image(block.querySelector('img.teaser-contact-picture, img'), document);
  if (!pic) return [body];
  const p = document.createElement('p'); p.append(pic);
  return [p, body];
}

const TILE = ':scope > .contact-block.normal-contact';

/** the teaser-grid of a run of contact tiles: this one and the tiles right after it (emptied) */
export function contactGridBlock(element, document) {
  // the run: this tile and the contact tiles right after it
  const tiles = [element];
  let next = element.nextElementSibling;
  while (next && next.querySelector(TILE)) { tiles.push(next); next = next.nextElementSibling; }
  const blocks = tiles.map((t) => t.querySelector(TILE));
  const rows = blocks.map((b) => contact(b, document));
  const cls = String(blocks[0]?.parentElement?.className || '');
  const cols = /grid6Col|gridHalfCol/.test(cls) ? 'cols-2' : (/grid4Col/.test(cls) ? 'cols-3' : 'cols-4');
  const variants = [cols];
  if (blocks.some((b) => b.classList.contains('teaserSpecial'))) variants.push('contact'); else variants.push('contact', 'person');
  tiles.slice(1).forEach((t) => t.replaceChildren());
  return WebImporter.Blocks.createBlock(document, { name: 'teaser-grid', variants, cells: rows });
}

export default function parse(element, { document }) {
  // in a www .teaser-content wrapper: its title and loose text go along (Volontariat: "Du hast Fragen?")
  const { before, after } = wrapperParts(element, document);
  const block = contactGridBlock(element, document);
  element.replaceWith(...before, block, ...after);
}
