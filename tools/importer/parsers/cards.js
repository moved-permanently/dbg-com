/* eslint-disable */
/* global WebImporter */
/*
 * cards: a www magazine collection (.magazine-item tiles) -> one row per tile:
 * image | <p><a>title</a></p> <p>text</p>. A collection title goes before the block as an <h2>
 * (plain "cards"); without one the block is "cards (listing)". A list with www's show-more button
 * (the blog search list of Insights) is "cards (listing, more)"; its items' tag lists (Podcast,
 * Corporate, …) go in a paragraph before the title, variant tags.
 */
import { titleTag } from '../lib/card-title.js';
import { text, image, link } from './utils.js';
import { tagLine } from '../lib/cardtags.js';

export default function parse(element, { document, url }) {
  // var3 tiles: subheadline, linked headline, detail text (no picture)
  const tiles = !!element.querySelector('.magazine-item-var3');
  const rows = [...element.querySelectorAll('.magazine-item')].map((item) => {
    if (tiles) {
      const a = item.closest('a[href]') || item.querySelector('a[href]');
      const body = document.createElement('div');
      const sub = text(item.querySelector('.magazine-item-var3-subheadline'));
      if (sub) { const p = document.createElement('p'); p.textContent = sub; body.append(p); }
      const head = text(item.querySelector('.magazine-item-var3-headline'));
      // without a link the headline is the tile's title (lib/card-title.js, order 131)
      const p = document.createElement(titleTag(!!a));
      if (a) p.append(link(a, document, head)); else p.textContent = head;
      body.append(p);
      const detail = text(item.querySelector('.magazine-item-var3-detailtext'));
      if (detail) { const d = document.createElement('p'); d.textContent = detail; body.append(d); }
      return ['', body];
    }
    const a = item.closest('a[href]') || item.querySelector('a[href]');
    const body = document.createElement('div');
    // the tag list (Insights: Podcast, Corporate): one paragraph before the title, variant tags
    const tags = tagLine([...item.querySelectorAll('.tag-list__item')].map((t) => t.textContent));
    if (tags) { const g = document.createElement('p'); g.textContent = tags; body.append(g); }
    const title = text(item.querySelector('.magazine-item-title'));
    // a tile without a link (Careers key figures) keeps its title as a heading, not a paragraph
    const p = document.createElement(titleTag(!!a));
    if (a) p.append(link(a, document, title)); else p.textContent = title;
    body.append(p);
    const t = text(item.querySelector('.magazine-item-text'));
    if (t) { const d = document.createElement('p'); d.textContent = t; body.append(d); }
    return [image(item.querySelector('.magazine-item-image img'), document) || '', body];
  });
  const heading = text(element.querySelector('.magazine-collection-title h2'));
  // the homepage teaser row is plain cards; titled or not, collections elsewhere are listings
  const home = /^\/dbg-(de|en)\/?$/.test(url ? new URL(url).pathname : '');
  const variants = heading && home ? [] : ['listing'];
  if (tiles) variants.push('tiles');
  if (!element.querySelector('.magazine-collection-title')) variants.push('no-title');
  if (tiles && [...element.querySelectorAll('.magazine-item-var3-subheadline')].some((t) => text(t))) variants.push('sub-first');
  if (!tiles && ![...element.querySelectorAll('.magazine-item-text')].some((t) => text(t))) variants.push('title-only');
  // www's blog search list (Insights) shows 6 tiles and "Mehr anzeigen": variant more does the same
  if (element.querySelector('[data-js-id="hits-blog-load-more"]')) variants.push('more');
  if (!tiles && element.querySelector('.magazine-item .tag-list__item')) variants.push('tags');
  // key figures (Careers: Employees >17,000): no links, the text a p--heading-2 figure
  const items = [...element.querySelectorAll('.magazine-item')];
  if (!tiles && items.length && items.every((i) => !(i.closest('a[href]') || i.querySelector('a[href]')) && i.querySelector('.magazine-item-text .p--heading-2'))) variants.push('figures');
  const tile = element.querySelector('.magazine-item')?.closest('.grid-item');
  if (tile && /gridHalfCol(?!-)/.test(tile.className.replace(/gridHalfCol-md/g, ''))) variants.push('half');
  // the related articles of an explainer or insight article: block magazine (same cells), as the German articles
  const article = document.body.hasAttribute('data-dbg-article');
  const block = WebImporter.Blocks.createBlock(document, { name: article ? 'magazine' : 'cards', variants: article ? [] : variants, cells: rows });
  if (heading) { const h = document.createElement('h2'); h.textContent = heading; element.replaceWith(h, block); } else element.replaceWith(block);
}
