/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-chart (amCharts) -> a chart block with the source's values, read from the source's
 * chartbox endpoint (data-js-chart-path) with a synchronous same-origin request during import:
 *   column-line-mix (traded contracts + open interest)   -> chart (column-line)
 *   stacked-column (Top STOXX Europe 600 sector futures)  -> chart (stacked)
 *   simple-column, one series (TRF: FTSE 100 TRF)         -> chart (stacked), one series named
 *                                                            after the chart's heading
 *   donut-chart, labels and values (TRF: Cleared volume)  -> chart (donut)
 *   any other type                                        -> table (compact)
 * The numbers stay authorable in the block's rows (English page: "." decimals, "," thousands).
 */
import { block, importWords, link, p } from './eurex-utils.js';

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

/** the block a www chart becomes, from its type (data-js-type) and the number of data keys */
export function chartBlockName(type, keyCount) {
  if (type === 'column-line-mix' && keyCount === 3) return 'Chart (column-line)';
  if (type === 'stacked-column' && keyCount > 2) return 'Chart (stacked)';
  if (type === 'simple-column' && keyCount === 2) return 'Chart (stacked)';
  if (type === 'donut-chart' && keyCount === 2) return 'Chart (donut)';
  return 'Table (compact)';
}

/** the chart's own heading (www puts it just before the chart, in the same column) */
function chartHeading(element) {
  const col = element.closest('.dbx-col-12') || element.parentElement;
  const h = col && col.querySelector('.dbx-card__heading, h2, h3');
  return h ? h.textContent.replace(/\s+/g, ' ').trim() : '';
}

export default function parse(element, { document, params = {} }) {
  const words = importWords(params.lang);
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
    element.replaceWith(p(document, link(document, 'https://www.eurex.com', words.chartOnWww)));
    return;
  }
  // as many decimals as the source sends (up to six: 3.02858 stays 3.02858)
  const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 6 }) : String(v ?? '').trim());
  const head = keys.map((k, i) => {
    const s = document.createElement('strong');
    s.textContent = i === 0 && /^(year|month)$/i.test(k) ? words.month : k;
    return s;
  });
  const body = rows.map((r) => keys.map((k) => fmt(r[k])));
  const type = element.getAttribute('data-js-type') || '';
  const name = chartBlockName(type, keys.length);
  if (type === 'simple-column' && name !== 'Table (compact)') {
    // the data source's keys are amCharts' defaults (country, visits): the category column is
    // the month, the one series is named after the chart's heading
    head[0].textContent = words.month;
    head[1].textContent = chartHeading(element) || 'Value';
  }
  // a donut is rows of label and value, without a header row
  element.replaceWith(block(document, name, name === 'Chart (donut)' ? body : [head, ...body]));
}
