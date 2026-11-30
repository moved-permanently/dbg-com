/* eslint-disable */
/* global WebImporter */
/**
 * Search apps of www.eurex.com -> placeholders for the data blocks another team builds
 * (docs/api/README.md). Until those blocks exist they render as plain divs.
 *   product search (search field, filters, results table) -> instrument-search | scope | eurex
 *   circulars search (search field, filter, results, pagination) -> news-feed | source | eurex-circulars
 */
import { dataBlock } from './eurex-utils.js';

export function productSearch(element, { document }) {
  element.replaceWith(dataBlock(document, 'Instrument-search', [['scope', 'eurex']]));
}

export function circulars(element, { document }) {
  element.replaceWith(dataBlock(document, 'News-feed', [['source', 'eurex-circulars']]));
}
