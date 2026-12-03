/* eslint-disable */
/* global WebImporter */
/*
 * image-map: www's dynamic image map (data-module="image-map": Our Story, Was wir tun) -> block
 * image-map: the picture with its own size ("1532 x 1200", read in onLoad in the browser), then one
 * row per area: the link | "circle x,y,r" (lib/image-map.js, order 143). www's hover pictures are
 * not taken; the block shows a ring on hover and focus.
 */
import { image } from './utils.js';
import { mapRows } from '../lib/image-map.js';

export default function parse(element, { document }) {
  const img = element.querySelector('img[data-areas], img');
  let areas = [];
  try { areas = JSON.parse(img?.getAttribute('data-areas') || '[]'); } catch (e) { areas = []; }
  const rows = mapRows(areas).map(({ href, label, area }) => {
    const a = document.createElement('a'); a.href = href; a.textContent = label;
    return [a, area];
  });
  const size = img?.getAttribute('data-dbg-natural') || '';
  // a map without areas is a picture (the annual report 2021's chapter banners, order 176)
  if (!rows.length) {
    const pic = image(img, document);
    if (!pic) { element.remove(); return; }
    const p = document.createElement('p'); p.append(pic); element.replaceWith(p); return;
  }
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'image-map', cells: [[image(img, document) || '', size], ...rows] }));
}
