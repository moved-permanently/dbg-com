/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-chart (amCharts) -> a chart block with the source's values, read from the source's
 * chartbox endpoint (data-js-chart-path) with a synchronous same-origin request during import:
 *   column-line-mix (traded contracts + open interest)   -> chart (column-line)
 *   stacked-column (Top STOXX Europe 600 sector futures)  -> chart (stacked)
 *   any other type                                        -> table (compact)
 * The numbers stay authorable in the block's rows (English page: "." decimals, "," thousands).
 */
import { block, link, p } from './eurex-utils.js';

/**
 * the chart rows of a chartbox answer: column-line charts send one list with every row, stacked
 * charts one list per category; both are read in full. The first key names the category; rows
 * without one are left out (the source chart leaves them out too); numeric strings become numbers.
 */
export function chartRows(data) {
  const all = (Array.isArray(data) ? data : []).flatMap((x) => (Array.isArray(x) ? x : [x]))
    .filter((r) => r && typeof r === 'object');
  const first = all.find((r) => Object.keys(r).length) || {};
  const keys = Object.keys(first);
  const cat = keys[0];
  const rows = all.filter((r) => cat && String(r[cat] ?? '').trim()).map((r) => {
    const o = {};
    keys.forEach((k) => {
      const v = r[k];
      if (k === cat) o[k] = String(v).trim();
      else o[k] = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : v;
    });
    return o;
  });
  return { keys, rows };
}

export default function parse(element, { document }) {
  const path = element.getAttribute('data-js-chart-path');
  let data = null;
  if (path) {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', new URL(path, 'https://www.eurex.com').href, false);
      xhr.send();
      if (xhr.status === 200) data = JSON.parse(xhr.responseText);
    } catch (e) { /* keep the note below */ }
  }
  const { keys, rows } = chartRows(data);
  if (!rows.length) {
    element.replaceWith(p(document, link(document, 'https://www.eurex.com', 'Chart on www.eurex.com')));
    return;
  }
  // as many decimals as the source sends (up to six: 3.02858 stays 3.02858)
  const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 6 }) : String(v ?? '').trim());
  const head = keys.map((k, i) => {
    const s = document.createElement('strong');
    s.textContent = i === 0 && /^(year|month)$/i.test(k) ? 'Month' : k;
    return s;
  });
  const body = rows.map((r) => keys.map((k) => fmt(r[k])));
  const type = element.getAttribute('data-js-type') || '';
  if (type === 'column-line-mix' && keys.length === 3) {
    element.replaceWith(block(document, 'Chart (column-line)', [head, ...body]));
    return;
  }
  if (type === 'stacked-column' && keys.length > 2) {
    element.replaceWith(block(document, 'Chart (stacked)', [head, ...body]));
    return;
  }
  element.replaceWith(block(document, 'Table (compact)', [head, ...body]));
}
