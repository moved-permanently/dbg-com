/* eslint-disable */
/* global WebImporter */
/*
 * media-album: a www media library album (pe15 media lightbox, Mediathek Audio) -> its header as
 * <h2> and the "show all" link, then the tiles as teaser-grid (cols-3, media, carousel): picture |
 * <h3> title and the tile's caption (role, © line; order 97, lib/album.js), as the German page has it. The tiles' players and the lightbox are not content of the page.
 */
import { text } from './utils.js';
import { captionLines, albumVariants } from '../lib/album.js';

const WWW = 'https://www.deutsche-boerse.com';

export default function parse(element, { document }) {
  const out = [];
  const header = element.querySelector('.media-lib-album-header');
  const h = text(header?.querySelector('h2, h3'));
  if (h) { const n = document.createElement('h2'); n.textContent = h; out.push(n); }
  const all = header?.querySelector('a[href]');
  if (all) {
    const p = document.createElement('p'); const a = document.createElement('a');
    a.href = new URL(all.getAttribute('href'), WWW).href; a.textContent = text(all);
    p.append(a); out.push(p);
  }
  const rows = [...element.querySelectorAll('.dbg-slider-container .teaser-media-container')].map((tile) => {
    const bg = (tile.querySelector('[style*="background-image"]')?.getAttribute('style') || '').match(/url\(['"]?([^'")]+)/);
    const poster = tile.querySelector('video[poster]')?.getAttribute('poster');
    // photo albums: a lazy <img> (data-src; the src is a 1 px placeholder)
    const lazy = [...tile.querySelectorAll('img')].map((i) => [i.getAttribute('data-src'), i.getAttribute('src')].find((u) => u && !u.startsWith('data:'))).find(Boolean);
    const src = (bg && bg[1]) || poster || lazy;
    const pic = document.createElement('p');
    if (src) { const img = document.createElement('img'); img.src = new URL(src, WWW).href; img.alt = ''; pic.append(img); }
    const title = document.createElement('h3');
    title.textContent = text(tile.querySelector('.media-desc-container h3, .media-desc-container h2'));
    // the caption under the title (photo albums): one paragraph, its lines kept apart by <br>
    const caption = document.createElement('p');
    captionLines(tile.querySelector('.media-desc-container > div:not([class]) > p')?.innerHTML).forEach((line, i) => {
      if (i) caption.append(document.createElement('br'));
      caption.append(line);
    });
    return caption.childNodes.length ? [pic, [title, caption]] : [pic, title];
  });
  if (rows.length) {
    out.push(document.createElement('hr'));
    out.push(WebImporter.Blocks.createBlock(document, { name: 'teaser-grid', variants: albumVariants(), cells: rows }));
  }
  element.replaceWith(...out);
}
