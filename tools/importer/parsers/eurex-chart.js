/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-chart (amCharts column-line mix: traded contracts + open interest per month) ->
 * chart (column-line), other chart types -> table (compact).
 * The chart data comes from the source's chartbox endpoint (data-js-chart-path), read with a
 * synchronous same-origin request during import. The dbg-com chart block has no column-line
 * variant, so the values go into a table (compact) block (the numbers stay authorable).
 */
import { block, link, p } from './eurex-utils.js';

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
  let rows = Array.isArray(data) ? data : [];
  if (Array.isArray(rows[0])) [rows] = rows;
  if (!rows.length || typeof rows[0] !== 'object') {
    element.replaceWith(p(document, link(document, 'https://www.eurex.com', 'Chart on www.eurex.com')));
    return;
  }
  const keys = Object.keys(rows[0]);
  const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : String(v).trim());
  const head = keys.map((k) => {
    const s = document.createElement('strong');
    s.textContent = k === 'year' ? 'Month' : k;
    return s;
  });
  const body = rows.map((r) => keys.map((k) => fmt(r[k])));
  // the source's column-line mix (traded contracts and open interest) -> chart (column-line);
  // any other chart keeps its values as a compact table (styles/eurex.css)
  const type = element.getAttribute('data-js-type') || '';
  if (type === 'column-line-mix' && keys.length === 3) {
    element.replaceWith(block(document, 'Chart (column-line)', [head, ...body]));
    return;
  }
  element.replaceWith(block(document, 'Table (compact)', [head, ...body]));
}
