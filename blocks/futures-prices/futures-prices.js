/**
 * futures-prices: Eurex futures quotes per expiry from /api/market/eurex/futures/{product}.
 * Rows: `product | FDAX`. The source line notes the delay from meta. Polls every 60 s.
 * Since order 209 volume, open interest and trades may come from the newest imported Eurex report
 * (figures.source report): then a trades column and a note with the report's business date.
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, t, localeFor, pageLang, readRows, renderSource, renderError, trendSpan, productDecimals,
  formatNumber, formatSigned, formatPercent, formatMonth, formatTime, scrollTable, nextId,
  pollWhileVisible, figuresNote,
} from '../../scripts/market.js';

const POLL_MS = 60000;
const PRICE_KEYS = ['bid', 'ask', 'last', 'settlement'];

function columns(digits) {
  const price = (v, l) => formatNumber(v, l, digits);
  const count = (v, l) => formatNumber(v, l, 0);
  return [
    { key: 'bidSize', label: 'bidSize', format: count },
    { key: 'bid', label: 'bid', format: price },
    { key: 'ask', label: 'ask', format: price },
    { key: 'askSize', label: 'askSize', format: count },
    { key: 'last', label: 'last', format: price },
    { key: 'change', label: 'change', change: true },
    { key: 'volume', label: 'volume', format: count },
    { key: 'openInterest', label: 'openInterest', format: count },
    { key: 'trades', label: 'trades', format: count },
    { key: 'settlement', label: 'settlement', format: price },
    { key: 'time', label: 'time', format: (v, l) => formatTime(v, l) },
  ];
}

function render(table, data, lang) {
  const locale = localeFor(lang);
  const expiries = Array.isArray(data.expiries) ? data.expiries : [];
  const prices = expiries.flatMap((e) => PRICE_KEYS.map((k) => e[k]));
  const digits = productDecimals(data.product, prices);
  // the Worker rounds change to 0.1, so it gets its own decimals; rows may come without a time
  const changes = expiries.map((e) => e.change);
  const changeDigits = Math.max(digits, productDecimals(data.product, changes));
  const fromReport = data.figures?.source === 'report';
  const cols = columns(digits)
    .filter((col) => col.key !== 'time' || expiries.some((e) => e.time))
    // order 209: trades only from the report (www's order book has none)
    .filter((col) => col.key !== 'trades' || fromReport);

  const caption = el('caption', '', t('futuresCaption', lang, {
    name: data.name || data.product, product: data.product, currency: data.currency || '',
  }).replace(/ in $/, ''));
  const thead = el('thead');
  const headRow = el('tr');
  const first = el('th', 'is-text', t('expiry', lang));
  first.scope = 'col';
  headRow.append(first, ...cols.map((col) => {
    const th = el('th', '', t(col.label, lang));
    th.scope = 'col';
    return th;
  }));
  thead.append(headRow);

  const tbody = el('tbody');
  expiries.forEach((row) => {
    const tr = el('tr');
    const th = el('th', 'is-text', formatMonth(row.expiry, locale));
    th.scope = 'row';
    tr.append(th, ...cols.map((col) => {
      const td = el('td');
      if (col.change) {
        td.append(trendSpan(formatSigned(row.change, locale, changeDigits), row.change, lang));
        td.append(el('span', 'data-sub', formatPercent(row.changePercent, locale)));
      } else {
        td.textContent = col.format(row[col.key], locale);
      }
      return td;
    }));
    tbody.append(tr);
  });
  table.replaceChildren(caption, thead, tbody);
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const product = (readRows(block).product || 'FDAX').toUpperCase();
  const table = el('table');
  const loading = el('p', 'data-loading', t('loading', lang));
  block.append(loading);
  const id = nextId('futures-prices');

  let shown = false;
  const load = async () => {
    try {
      const data = await fetchApi(`/api/market/eurex/futures/${encodeURIComponent(product)}`);
      render(table, data, lang);
      if (!shown) {
        loading.replaceWith(scrollTable(table, id));
        shown = true;
      } else {
        table.querySelector('caption').id = id;
      }
      renderSource(block, data.meta, lang);
      // order 209: whose volume, open interest and trades these are (the report's business date)
      let note = block.querySelector(':scope > .data-figures');
      const text = figuresNote(data.figures, lang);
      if (text && !note) {
        note = el('p', 'data-figures');
        block.querySelector(':scope > .data-source')?.before(note);
      }
      if (note) {
        if (text) note.textContent = text;
        else note.remove();
      }
      renderError(block, null);
    } catch (error) {
      if (!shown) loading.remove();
      renderError(block, error, lang, shown);
    }
  };
  load();
  pollWhileVisible(load, POLL_MS);
}
