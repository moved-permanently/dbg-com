/* eslint-disable */
/* global WebImporter */
/*
 * news-list: a www .outerList of releases -> one row per item: <p><a>date</a></p> | <h2><a>title</a></h2>.
 * Claimed as the www row-slot (.row-one-slot with an .outerList): its <h2> title goes before the block,
 * its bold "all …" link after it. On the media landing page the German page shows the live list
 * instead: block news-feed (source dbg-press, limit 5), so the English one does too.
 */
import { text, cta } from './utils.js';

export function listBlock(list, document) {
  const rows = [...list.querySelectorAll('li.item')].map((li) => {
    const href = li.querySelector('a[href]')?.getAttribute('href') || '';
    const dp = document.createElement('p'); const da = document.createElement('a'); da.href = href; da.textContent = text(li.querySelector('.search-hit-teaser-date')); dp.append(da);
    const h = document.createElement('h2'); const ha = document.createElement('a'); ha.href = href;
    ha.textContent = text(li.querySelector('.search-hit-download-title')) || text(li.querySelector('h2')); h.append(ha);
    return [dp, h];
  });
  return WebImporter.Blocks.createBlock(document, { name: 'news-list', cells: rows });
}

export const ctas = (root, document) => [...root.querySelectorAll('a.button-target-link[href]')]
  .filter((a) => !a.closest('.outerList') && text(a)).map((a) => cta(a, document));

export default function parse(element, { document, url }) {
  const out = [];
  const title = text(element.querySelector('.row-slot-title'));
  if (title) { const h = document.createElement('h2'); h.textContent = title; out.push(h); }
  if (/^\/dbg-(de|en)\/media\/?$/.test(new URL(url).pathname)) {
    out.push(WebImporter.Blocks.createBlock(document, { name: 'news-feed', cells: [['source', 'dbg-press'], ['limit', '5']] }));
  } else {
    element.querySelectorAll('.outerList').forEach((l) => out.push(listBlock(l, document)));
  }
  out.push(...ctas(element, document));
  element.replaceWith(...out);
}
