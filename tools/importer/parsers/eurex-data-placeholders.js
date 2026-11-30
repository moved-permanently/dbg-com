/* eslint-disable */
/* global WebImporter */
/**
 * Search apps of www.eurex.com -> placeholders for the data blocks another team builds
 * (docs/api/README.md). Until those blocks exist they render as plain divs.
 *   product search (search field, filters, results table) -> instrument-search | scope | eurex
 *   circulars search (search field, filter, results, pagination) -> news-feed | source | eurex-circulars
 *   the same app on the site search page (/ex-en/search/...) -> site-search | brand | eurex
 */
import { dataBlock } from './eurex-utils.js';

export function productSearch(element, { document }) {
  element.replaceWith(dataBlock(document, 'Instrument-search', [['scope', 'eurex']]));
}

export function circulars(element, { document, params }) {
  // the same search app runs the source's site search (/ex-en/search/...): there it becomes
  // the site-search block, limited to Eurex pages by default
  if (/\/ex-en\/search\//.test(new URL(params.originalURL || 'https://x/').pathname)) {
    element.replaceWith(dataBlock(document, 'Site-search', [['brand', 'eurex']]));
    return;
  }
  element.replaceWith(dataBlock(document, 'News-feed', [['source', 'eurex-circulars']]));
}
