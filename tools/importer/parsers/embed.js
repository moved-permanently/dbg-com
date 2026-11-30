/* eslint-disable */
/* global WebImporter */
/*
 * embed: a run of www iframe tiles (responsive-IFrame .daxteaser-iframe with data-js-link,
 * M08 iframes) -> one row per frame: <h3>title</h3> | link to the frame URL | height in px.
 * A www .htmlBox wall (walls.io) is "embed (social)": the link text is the frame's title.
 * The parser takes the following sibling tiles of the run into the same block.
 */
import { text } from './utils.js';

const TILE = '.iframe-container[data-module="responsive-IFrame"], .M08_iframe';

function row(tile, document) {
  const title = text(tile.querySelector('h3'));
  const dax = tile.querySelector('[data-js-link]');
  const frame = tile.querySelector('iframe[src]');
  const url = dax?.getAttribute('data-js-link') || frame?.getAttribute('src') || '';
  const height = dax?.getAttribute('data-js-default-height') || frame?.getAttribute('height')
    || (/height:\s*(\d+)px/.exec(frame?.getAttribute('style') || '') || [])[1] || '300';
  const h = document.createElement('h3');
  h.textContent = title;
  const p = document.createElement('p');
  const a = document.createElement('a');
  a.href = url;
  a.textContent = frame?.getAttribute('title') || url;
  p.append(a);
  return [title ? h : '', p, height];
}

export default function parse(element, { document }) {
  if (element.matches('.htmlBox')) {
    // a social wall (walls.io) is the wide social variant; any other boxed frame a plain embed
    const social = /walls\.io/.test(element.querySelector('iframe')?.getAttribute('src') || '');
    // a boxed frame without a title is link | height (no empty title cell), as on the German pages
    const cells = row(element, document).filter((c, i) => i !== 0 || c);
    element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'embed', variants: social ? ['social'] : [], cells: [cells] }));
    return;
  }
  const tiles = [element];
  let next = element.nextElementSibling;
  while (next && next.matches(TILE)) { tiles.push(next); next = next.nextElementSibling; }
  const rows = tiles.map((t) => row(t, document));
  tiles.slice(1).forEach((t) => t.replaceChildren());
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'embed', cells: rows }));
}
