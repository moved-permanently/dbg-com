/* eslint-disable */
/* global WebImporter */
/* video: www .teaser-media-container with a <video> -> poster | link to the .mp4 (its DA copy under
 * /media/landing/), caption heading when there is one; variant wide for a full-width (grid12Col) player */
import { text } from './utils.js';
import { VIDEOS } from './media-links.js';

export function videoLink(src, document) {
  const blob = (/\/resource\/blob\/(\d+)\//.exec(src) || [])[1];
  const href = VIDEOS[blob] || `/media/landing/${src.split(/[?#]/)[0].split('/').pop()}`;
  const p = document.createElement('p');
  const a = document.createElement('a');
  a.href = href;
  a.textContent = href;
  p.append(a);
  return p;
}

export default function parse(element, { document }) {
  const v = element.querySelector('video[src]');
  const rows = [];
  const poster = v.getAttribute('poster');
  let img = '';
  if (poster) { img = document.createElement('img'); img.src = poster; img.alt = ''; }
  rows.push([img, videoLink(v.getAttribute('src'), document)]);
  const caption = text(element.querySelector('.media-desc-container h2, .media-desc-container h3, .media-title'));
  if (caption) { const h = document.createElement('h3'); h.textContent = caption; rows.push([h]); }
  const variants = /grid12Col|gridMaxCol/.test(element.parentElement?.className || '') ? ['wide'] : [];
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'video', variants, cells: rows }));
}
