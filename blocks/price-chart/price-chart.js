/**
 * price-chart: intraday line chart of an index as inline SVG from
 * /api/market/index/{isin}/intraday. Rows: `isin | DE0008469008`, optional `resolution | 1|5|15`.
 * Previous close as a dashed line; hover, touch or arrow keys show time and value.
 * Text alternative: a summary sentence and the values as a table. Polls every 60 s.
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, t, localeFor, pageLang, readRows, renderSource, renderError, indexName, nextId,
  formatNumber, formatPercent, formatTime, pollWhileVisible,
} from '../../scripts/market.js';
import {
  chartGeometry, nearestIndex, hourTicks, summarize,
} from './geometry.js';

const POLL_MS = 60000;
const SVG = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs, text) {
  const node = document.createElementNS(SVG, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
  if (text !== undefined) node.textContent = text;
  return node;
}

function valuesTable(points, lang, locale, name) {
  const table = el('table');
  table.append(el('caption', 'visually-hidden', t('chartTitle', lang, { name })));
  const head = el('tr');
  [t('time', lang), t('last', lang)].forEach((label) => {
    const th = el('th', '', label);
    th.scope = 'col';
    head.append(th);
  });
  const thead = el('thead');
  thead.append(head);
  const tbody = el('tbody');
  points.forEach((p) => {
    const tr = el('tr');
    const th = el('th', '', formatTime(p.t, locale));
    th.scope = 'row';
    tr.append(th, el('td', '', formatNumber(p.v, locale)));
    tbody.append(tr);
  });
  table.append(thead, tbody);
  return table;
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const locale = localeFor(lang);
  const config = readRows(block);
  const isin = (config.isin || 'DE0008469008').toUpperCase();
  const resolution = ['1', '5', '15'].includes(config.resolution) ? config.resolution : '5';
  const ids = { title: nextId('price-chart-title'), summary: nextId('price-chart-summary') };

  let name = isin;
  let data = null;
  let active = -1;

  const figure = el('figure', 'price-chart-figure');
  const title = el('p', 'price-chart-title', t('chartTitle', lang, { name }));
  title.id = ids.title;
  const readout = el('p', 'price-chart-readout');
  readout.setAttribute('aria-live', 'polite');
  const plot = el('div', 'price-chart-plot');
  const summary = el('p', 'visually-hidden');
  summary.id = ids.summary;
  const details = el('details', 'price-chart-values');
  details.append(el('summary', '', t('chartValues', lang)));
  figure.append(title, readout, plot, summary, details);
  const loading = el('p', 'data-loading', t('loading', lang));
  block.append(loading);

  const describe = () => {
    title.textContent = t('chartTitle', lang, { name });
    const s = summarize(data?.points, data?.prevClose);
    if (!s) {
      summary.textContent = '';
      return;
    }
    summary.textContent = t('chartSummary', lang, {
      name,
      from: formatTime(s.from, locale),
      to: formatTime(s.to, locale),
      open: formatNumber(s.open, locale),
      high: formatNumber(s.high, locale),
      low: formatNumber(s.low, locale),
      last: formatNumber(s.last, locale),
      percent: formatPercent(s.changePercent, locale),
      prevClose: formatNumber(data.prevClose, locale),
    });
  };

  const draw = () => {
    if (!data) return;
    const width = Math.max(280, Math.round(plot.clientWidth || block.clientWidth || 700));
    const height = width < 600 ? 220 : 300;
    const box = {
      width, height, top: 12, right: 72, bottom: 28, left: 4,
    };
    const g = chartGeometry(data.points, data.prevClose, box);
    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: 'img',
      tabindex: '0',
      'aria-labelledby': `${ids.title} ${ids.summary}`,
      class: 'price-chart-svg',
    });
    const bottomY = height - box.bottom;
    const rightX = width - box.right;

    g.yTicks.forEach(({ value, y }) => {
      svg.append(svgEl('line', {
        x1: box.left, x2: rightX, y1: y, y2: y, class: 'price-chart-grid',
      }));
      svg.append(svgEl('text', {
        x: rightX + 8, y: y + 4, class: 'price-chart-label',
      }, formatNumber(value, locale, value % 1 ? 1 : 0)));
    });
    if (g.xFrom !== null) {
      const every = width < 600 ? 2 : 1;
      hourTicks(g.xFrom, g.xTo, every).forEach((ms) => {
        const x = g.x(ms);
        svg.append(svgEl('line', {
          x1: x, x2: x, y1: bottomY, y2: bottomY + 4, class: 'price-chart-axis',
        }));
        svg.append(svgEl('text', {
          x, y: height - 6, class: `price-chart-label is-time${x < 24 ? ' is-start' : ''}`,
        }, formatTime(new Date(ms).toISOString(), locale)));
      });
    }
    svg.append(svgEl('line', {
      x1: box.left, x2: rightX, y1: bottomY, y2: bottomY, class: 'price-chart-axis',
    }));
    if (g.prevY !== null) {
      svg.append(svgEl('line', {
        x1: box.left, x2: rightX, y1: g.prevY, y2: g.prevY, class: 'price-chart-prev',
      }));
      svg.append(svgEl('text', {
        x: box.left + 4, y: g.prevY - 6, class: 'price-chart-label is-prev',
      }, `${t('prevClose', lang)} ${formatNumber(data.prevClose, locale)}`));
    }
    if (g.coords.length) {
      const first = g.coords[0];
      const last = g.coords.at(-1);
      svg.append(svgEl('path', {
        d: `${g.path} L${last.x},${bottomY} L${first.x},${bottomY} Z`, class: 'price-chart-area',
      }));
      svg.append(svgEl('path', { d: g.path, class: 'price-chart-line' }));
      svg.append(svgEl('circle', {
        cx: last.x, cy: last.y, r: 4, class: 'price-chart-dot',
      }));
    }
    const cross = svgEl('line', {
      y1: box.top, y2: bottomY, class: 'price-chart-cross', visibility: 'hidden',
    });
    const marker = svgEl('circle', { r: 5, class: 'price-chart-marker', visibility: 'hidden' });
    const hit = svgEl('rect', {
      x: box.left, y: 0, width: rightX - box.left, height, class: 'price-chart-hit',
    });
    svg.append(cross, marker, hit);

    const show = (index) => {
      active = index;
      const c = g.coords[index];
      if (!c) {
        cross.setAttribute('visibility', 'hidden');
        marker.setAttribute('visibility', 'hidden');
        readout.textContent = '';
        return;
      }
      cross.setAttribute('x1', c.x);
      cross.setAttribute('x2', c.x);
      cross.setAttribute('visibility', 'visible');
      marker.setAttribute('cx', c.x);
      marker.setAttribute('cy', c.y);
      marker.setAttribute('visibility', 'visible');
      readout.textContent = `${formatTime(c.t, locale)} · ${formatNumber(c.v, locale)}`;
    };
    const fromPointer = (event) => {
      const rect = svg.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * width;
      show(nearestIndex(g.coords, x));
    };
    svg.addEventListener('pointermove', fromPointer);
    svg.addEventListener('pointerdown', fromPointer);
    svg.addEventListener('pointerleave', () => { if (document.activeElement !== svg) show(-1); });
    svg.addEventListener('focus', () => show(active >= 0 ? active : g.coords.length - 1));
    svg.addEventListener('blur', () => show(-1));
    svg.addEventListener('keydown', (event) => {
      const moves = {
        ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity,
      };
      if (!(event.key in moves)) return;
      event.preventDefault();
      const from = active < 0 ? 0 : active;
      show(Math.min(g.coords.length - 1, Math.max(0, from + moves[event.key])));
    });

    plot.replaceChildren(svg);
    if (active >= g.coords.length) active = -1;
    if (document.activeElement === svg && active >= 0) show(active);
  };

  let shown = false;
  const load = async () => {
    try {
      data = await fetchApi(`/api/market/index/${encodeURIComponent(isin)}/intraday?resolution=${resolution}`);
      data.points = Array.isArray(data.points) ? data.points : [];
      if (!shown) {
        loading.replaceWith(figure);
        shown = true;
      }
      const hadFocus = plot.contains(document.activeElement);
      draw();
      if (hadFocus) plot.querySelector('svg')?.focus();
      describe();
      details.querySelector('table')?.remove();
      details.append(valuesTable(data.points, lang, locale, name));
      renderSource(block, data.meta, lang);
      renderError(block, null);
    } catch (error) {
      if (!shown) loading.remove();
      renderError(block, error, lang, shown);
    }
  };

  indexName(isin).then((found) => {
    name = found;
    describe();
    details.querySelector('caption')?.replaceChildren(t('chartTitle', lang, { name }));
  });
  load();
  pollWhileVisible(load, POLL_MS);

  let resizeTimer;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(draw, 150);
  }).observe(plot);
}
