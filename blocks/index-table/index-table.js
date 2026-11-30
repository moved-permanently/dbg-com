/**
 * index-table: constituents of an index from /api/market/index/{isin}/constituents.
 * Rows: `isin | DE0008469008`, optional `title | …` and
 * `sort | turnover|changePercent|name|last|volume`.
 * Sortable columns; polls every 60 s while the tab is visible.
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, t, localeFor, pageLang, readRows, renderSource, renderError, trendSpan, sortItems,
  formatNumber, formatPercent, formatCompact, indexName, scrollTable, nextId, pollWhileVisible,
} from '../../scripts/market.js';

const POLL_MS = 60000;

const COLUMNS = [
  {
    key: 'name', label: 'name', text: true, first: 'asc',
  },
  { key: 'last', label: 'last', format: (v, l) => formatNumber(v, l) },
  { key: 'changePercent', label: 'changePercent', trend: true },
  { key: 'volume', label: 'volume', format: (v, l) => formatNumber(v, l, 0) },
  { key: 'turnover', label: 'turnover', format: (v, l) => formatCompact(v, l) },
];

function headRow(state, lang, onSort) {
  const tr = el('tr');
  COLUMNS.forEach((col) => {
    const th = el('th', col.text ? 'is-text' : '');
    th.scope = 'col';
    const active = state.key === col.key;
    th.setAttribute('aria-sort', active ? `${state.order}ending` : 'none');
    let icon = '↕';
    if (active) icon = state.order === 'asc' ? '▲' : '▼';
    const button = el('button', 'index-table-sort');
    button.type = 'button';
    button.append(
      el('span', '', t(col.label, lang)),
      el('span', 'index-table-sort-icon', icon),
    );
    button.lastChild.setAttribute('aria-hidden', 'true');
    button.addEventListener('click', () => onSort(col));
    th.append(button);
    tr.append(th);
  });
  return tr;
}

function bodyRow(item, lang, locale) {
  const tr = el('tr');
  COLUMNS.forEach((col) => {
    if (col.key === 'name') {
      const th = el('th', 'is-text');
      th.scope = 'row';
      th.append(document.createTextNode(item.name || item.isin));
      th.append(el('span', 'data-sub', [item.wkn, item.isin].filter(Boolean).join(' · ')));
      tr.append(th);
      return;
    }
    const td = el('td');
    if (col.trend) {
      const text = formatPercent(item[col.key], locale);
      td.append(trendSpan(text, item.change ?? item[col.key], lang));
    } else td.textContent = col.format(item[col.key], locale);
    tr.append(td);
  });
  return tr;
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const locale = localeFor(lang);
  const config = readRows(block);
  const isin = (config.isin || 'DE0008469008').toUpperCase();
  const firstKey = COLUMNS.find((c) => c.key.toLowerCase() === String(config.sort || '').toLowerCase());
  const state = { key: firstKey?.key || 'turnover', order: firstKey?.first || 'desc' };

  const table = el('table');
  const caption = el('caption', '', config.title || t('constituents', lang, { name: isin }));
  const thead = el('thead');
  const tbody = el('tbody');
  table.append(caption, thead, tbody);
  const loading = el('p', 'data-loading', t('loading', lang));
  block.append(loading);
  if (!config.title) {
    indexName(isin).then((name) => { caption.textContent = t('constituents', lang, { name }); });
  }

  let items = [];
  const draw = () => {
    // eslint-disable-next-line no-use-before-define
    thead.replaceChildren(headRow(state, lang, onSort));
    tbody.replaceChildren(...sortItems(items, state.key, state.order, locale)
      .map((item) => bodyRow(item, lang, locale)));
  };
  const onSort = (col) => {
    if (state.key === col.key) state.order = state.order === 'asc' ? 'desc' : 'asc';
    else Object.assign(state, { key: col.key, order: col.first || 'desc' });
    draw();
    thead.querySelector('th[aria-sort$="ending"] button')?.focus();
  };

  let shown = false;
  const load = async () => {
    try {
      const data = await fetchApi(`/api/market/index/${encodeURIComponent(isin)}/constituents?sort=turnover&order=desc`);
      items = Array.isArray(data.items) ? data.items : [];
      const focused = thead.contains(document.activeElement)
        ? [...thead.querySelectorAll('button')].indexOf(document.activeElement) : -1;
      draw();
      if (focused >= 0) thead.querySelectorAll('button')[focused]?.focus();
      if (!shown) {
        loading.replaceWith(scrollTable(table, nextId('index-table')));
        shown = true;
      }
      renderSource(block, data.meta, lang);
      renderError(block, null);
    } catch (error) {
      if (!shown) loading.remove();
      renderError(block, error, lang, shown);
    }
  };
  load();
  pollWhileVisible(load, POLL_MS);
}
