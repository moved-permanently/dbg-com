/**
 * instrument-compare (order 85.3): two instruments from /api/instruments/search side by side,
 * for an IT audience. The same block in two renderers, to measure what React costs in a block:
 * - default: React 18 (vendored UMD builds in ./vendor, loaded only by pages with this block;
 *   createElement, no JSX, so no build step);
 * - variant `plain`: the same UI with the DOM.
 * Rows (both optional): `left | ISIN or name` and `right | ISIN or name`, the preset instruments.
 * Pure part (fields, formats, labels): ./compare.js.
 */
import { fetchApi } from '../../scripts/api.js';
import { compareLabels, configFromRows } from './compare.js';

const LIMIT = 5;

/** Up to LIMIT hits for a query (the API's items). */
async function searchInstruments(query, signal) {
  const q = encodeURIComponent(String(query).trim());
  const body = await fetchApi(`/api/instruments/search?q=${q}&limit=${LIMIT}`, { signal });
  return Array.isArray(body.items) ? body.items : [];
}

export default async function decorate(block) {
  const rows = [...block.children].map((row) => [...row.children].map((c) => c.textContent));
  block.textContent = '';
  const lang = document.documentElement.lang || 'de';
  const ctx = {
    config: configFromRows(rows),
    lang,
    labels: compareLabels(lang),
    search: searchInstruments,
  };
  const ui = block.classList.contains('plain')
    ? await import('./plain-ui.js')
    : await import('./react-ui.js');
  await ui.default(block, ctx);
}
