/* eslint-disable */
/* global WebImporter */
/*
 * glossary: the www glossary search list (Börsenlexikon / Glossary) -> block glossary, one row per
 * term: the term as a link to its www article, then its short definition, as the German page has
 * it. The terms of all result pages come from onLoad (data-dbg-glossary); without them, the
 * terms the page itself shows.
 */
import { text } from './utils.js';

const WWW = 'https://www.deutsche-boerse.com';

/** the hits of one result page of the list (a document or an element) */
export function pageHits(root) {
  return [...root.querySelectorAll('.search-result-hit')].map((hit) => {
    const a = hit.querySelector('a.search-hit-download-title');
    return {
      href: a ? new URL(a.getAttribute('href'), WWW).href : '',
      title: text(a),
      // no definition box: no definition cell (the block leaves the line out); an empty box: an empty cell
      text: hit.querySelector('.search-hit-subtitle-container') ? text(hit.querySelector('.search-hit-subtitle-container')) : null,
    };
  }).filter((h) => h.href);
}

export default function parse(element, { document }) {
  let hits = [];
  try { hits = JSON.parse(element.getAttribute('data-dbg-glossary') || '[]'); } catch (e) { hits = []; }
  if (!hits.length) hits = pageHits(element);
  const rows = hits.map((h) => {
    const a = document.createElement('a');
    a.href = h.href;
    a.textContent = h.title;
    return h.text === null || h.text === undefined ? [a] : [a, h.text];
  });
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'glossary', cells: rows }));
}
