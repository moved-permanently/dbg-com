/**
 * index-snapshot: one index from /api/market/index/{isin}. Rows: `isin | DE0008469008`.
 * Polls every 30 s while the tab is visible.
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, t, localeFor, pageLang, readRows, renderSource, renderError, trendSpan,
  formatNumber, formatSigned, formatPercent, formatTime, pollWhileVisible,
} from '../../scripts/market.js';

const POLL_MS = 30000;

function fact(label, value) {
  const wrap = el('div', 'index-snapshot-fact');
  wrap.append(el('dt', '', label), el('dd', '', value));
  return wrap;
}

function render(body, data, lang) {
  const locale = localeFor(lang);
  const unit = data.currency === 'PTS' || !data.currency ? t('points', lang) : data.currency;
  const name = el('p', 'index-snapshot-name', data.name || data.isin);
  const last = el('p', 'index-snapshot-last');
  last.append(
    el('span', 'index-snapshot-value', formatNumber(data.last, locale)),
    el('span', 'index-snapshot-unit', ` ${unit}`),
  );
  const change = el('p', 'index-snapshot-change');
  change.append(trendSpan(
    `${formatSigned(data.change, locale)} (${formatPercent(data.changePercent, locale)})`,
    data.change,
    lang,
  ));
  const facts = el('dl', 'index-snapshot-facts');
  facts.append(
    fact(t('dayRange', lang), `${formatNumber(data.dayLow, locale)} – ${formatNumber(data.dayHigh, locale)}`),
    fact(t('prevClose', lang), formatNumber(data.prevClose, locale)),
    fact(t('time', lang), formatTime(data.time, locale)),
  );
  body.replaceChildren(name, last, change, facts);
  body.removeAttribute('aria-busy');
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const isin = (readRows(block).isin || 'DE0008469008').toUpperCase();
  const body = el('div', 'index-snapshot-body');
  body.setAttribute('aria-busy', 'true');
  body.append(el('p', 'data-loading', t('loading', lang)));
  block.append(body);

  let hasData = false;
  const load = async () => {
    try {
      const data = await fetchApi(`/api/market/index/${encodeURIComponent(isin)}`);
      render(body, data, lang);
      renderSource(block, data.meta, lang);
      renderError(block, null);
      hasData = true;
    } catch (error) {
      if (!hasData) body.replaceChildren();
      renderError(block, error, lang, hasData);
    }
  };
  load();
  pollWhileVisible(load, POLL_MS);
}
