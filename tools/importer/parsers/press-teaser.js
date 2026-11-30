/* eslint-disable */
/* global WebImporter */
/*
 * press-teaser: the www half/half band (first half: visual with the share price frame,
 * m08-iframe-media; second half: the latest press releases, .outerList) -> rows:
 *   visual | <p><a href=frame>Deutsche Börse Aktie|Share</a></p>   (accessible frame title)
 *   <h2>list title</h2>
 *   per release: <p><a>date</a></p> | <h2><a>title</a></h2>
 *   <p><strong><a>all releases</a></strong></p>
 * The parser takes the second half (the next sibling) into the block.
 */
import { text, image, cta } from './utils.js';

export default function parse(element, { document, url }) {
  const en = /\/dbg-en(\/|$)/.test(new URL(url).pathname);
  const rows = [];
  const frame = element.querySelector('[data-js-link]');
  const visual = image(element.querySelector('.responsive-iframe-media-container img'), document);
  const p = document.createElement('p');
  if (frame) {
    const a = document.createElement('a');
    a.href = frame.getAttribute('data-js-link');
    a.textContent = en ? 'Deutsche Börse Share' : 'Deutsche Börse Aktie';
    p.append(a);
  }
  rows.push([visual || '', p]);
  const second = element.nextElementSibling?.matches('.dbg-half-content-row.second-half') ? element.nextElementSibling : null;
  if (second) {
    const title = text(second.querySelector('.row-slot-title'));
    if (title) { const h = document.createElement('h2'); h.textContent = title; rows.push([h]); }
    second.querySelectorAll('.outerList li.item').forEach((li) => {
      const a = li.querySelector('a[href]');
      const date = text(li.querySelector('.search-hit-teaser-date'));
      const t = text(li.querySelector('.search-hit-download-title')) || text(li.querySelector('h2'));
      const dp = document.createElement('p'); const da = document.createElement('a'); da.href = a.getAttribute('href'); da.textContent = date; dp.append(da);
      const h = document.createElement('h2'); const ha = document.createElement('a'); ha.href = a.getAttribute('href'); ha.textContent = t; h.append(ha);
      rows.push([dp, h]);
    });
    second.querySelectorAll('a.button-target-link[href]').forEach((a) => rows.push([cta(a, document)]));
    second.replaceChildren();
  }
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'press-teaser', cells: rows }));
}
