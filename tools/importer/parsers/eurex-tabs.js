/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-tabs -> tabs (panels): one row per label, then one section per panel (the block moves the
 * next N sections in). Nested Eurex components in the panels are converted (news-list, table,
 * accordion, further-information). On futures product pages the quotes app becomes a
 * `futures-prices` placeholder; panels the source fills by script ("loading...") link to the source.
 */
import {
  block, convertInner, frag, futuresPrices, hasOrderBook, heading, hr, importWords, isLinkListPanel, link, p, txt,
} from './eurex-utils.js';

/** a converted panel's text parts in order (isLinkListPanel): headings, lists, other text */
function panelParts(content) {
  const parts = [];
  content.querySelectorAll('h1, h2, h3, h4, h5, h6, p, ul, ol, table').forEach((el) => {
    if (el.parentElement.closest('ul, ol, table')) return;
    if (el.matches('table')) { parts.push({ kind: 'text' }); return; }
    if (el.matches('ul, ol')) {
      const linkOnly = [...el.children].every((li) => {
        const as = li.querySelectorAll('a[href]');
        return as.length === 1 && txt(li) === txt(as[0]);
      });
      parts.push({ kind: 'list', linkOnly });
      return;
    }
    if (!txt(el)) return;
    const bold = el.matches('p') && !el.querySelector('a') && [...el.querySelectorAll('strong, b')].map(txt).join(' ') === txt(el);
    const label = el.matches('p[class*="p--heading"]');
    parts.push({ kind: /^H\d$/.test(el.tagName) || bold || label ? 'heading' : 'text' });
  });
  return parts;
}
import chartParser from './eurex-chart.js';
import cardRowParser from './eurex-card-row.js';


export default function parse(element, { document, params }) {
  // tabs whose strip www's script has not built yet (Frankfurt 2023's agenda, order 193): the labels
  // are h3[data-js-tab-title] before each [data-js-tab-panel]; they came out as open text
  const built = element.querySelectorAll('.dbx-tabs__tab-list li').length > 0;
  const labels = (built ? [...element.querySelectorAll('.dbx-tabs__tab-list li')]
    : [...element.querySelectorAll('[data-js-tab-title]')].filter((t) => t.closest('.dbx-tabs') === element))
    .map(txt).filter(Boolean);
  const panels = [...element.querySelectorAll(built ? '.dbx-tabs__tab-panel' : '[data-js-tab-panel]')]
    .filter((pn) => !pn.parentElement.closest('.dbx-tabs__tab-panel, [data-js-tab-panel]'));
  if (!labels.length || !panels.length) return;
  // the product code ends the product page's h1 ("DAX® Futures (FDAX)"); the header may be parsed already
  const titles = [...document.querySelectorAll('.dbx-product-header__title, h1')].map(txt);
  const product = titles.map((t) => (t.match(/\(([A-Z0-9]{3,6})\)\s*$/) || [])[1]).find(Boolean);
  // panels rendered by the source's script apps (CSS-module class names such as _filter_container_1y9l5_1)
  // panels the source fills with its script apps (quotes, statistics, calendars, order book) link to the
  // source; authored panels (rich text, lists, price tables) are kept
  const KEEP = '.dbx-richtext, aside.dbx-news-list, .dbx-prices-table, .dbx-accordion, aside.dbx-linklist, table.richtextTable';
  // the source's apps also render tables (order book, calendar): those tabs are always live
  const LIVE_TABS = /^(statistics|trading hours|trading calendar|order book)$/i;
  const isApp = (el, tab) => LIVE_TABS.test(tab || '') || !el.querySelector(KEEP);
  const prev = element.previousElementSibling;
  const out = [hr(document)];
  if (prev && prev.matches('h2.dbx-tabs__heading')) { out.push(heading(document, 2, txt(prev))); prev.remove(); }
  out.push(block(document, 'Tabs (panels)', labels.map((l) => [l])));
  const source = params.originalURL || '';
  panels.forEach((panel, i) => {
    out.push(hr(document));
    const content = panel.querySelector('.dbx-tabs__tab-panel__content-wrapper') || panel;
    const quotes = content.querySelector('[class*="_future_prices_container"]');
    if (product && (quotes || /prices|quotes/i.test(labels[i] || ''))) {
      // a product whose www page has the full order book (futures) gets the futures-prices data
      // block, whatever its code: the Worker's products sheet (/data/eurex-products) says which
      // codes answer (order 126); options and other pages keep a link to the source's live quotes
      const sourceLink = () => {
        const a = link(document, source, importWords(params.lang).onWww(labels[i]));
        a.setAttribute('data-eurex-source', '');
        return p(document, a);
      };
      if (params.orderBook) out.push(...futuresPrices(document, product, params.lang));
      else out.push(sourceLink());
      return;
    }
    const app = isApp(content, labels[i]);
    // charts in a panel (TRF: Cleared volume YTM) become chart blocks; they were dropped
    // (a chart inside a list item, TRF's donut, moves after the list: a block cannot sit in a list)
    if (!app) {
      content.querySelectorAll('.dbx-chart').forEach((c) => {
        const list = c.closest('ul, ol');
        if (list) list.after(c);
        chartParser(c, { document, params });
      });
    }
    // card rows in a panel (Special & GC Repo: GC Baskets, Specials) become teaser-grids, as
    // outside tabs; they came out as plain text
    if (!app) {
      // only rows of grey and navy cards: picture and video cards (TRF's videos) keep the
      // conversion they had, with their thumbnails
      [...content.querySelectorAll('.dbx-row-equalized:has(.dbx-card)')]
        .filter((r) => !r.parentElement.closest('.dbx-row-equalized:has(.dbx-card)'))
        .filter((r) => [...r.querySelectorAll('.dbx-card')].every((c) => c.matches('.dbx-card--default, .dbx-card--highlight')))
        .forEach((r) => cardRowParser(r, { document, params }));
    }
    if (!app) convertInner(document, content, { asOf: params.pricesAsOf });
    const t = txt(content).replace(/loading\.\.\./gi, '').trim();
    if (!t || app) {
      const a = link(document, source, importWords(params.lang).onWww(labels[i]));
      a.setAttribute('data-eurex-source', ''); // keep the source URL (cleanup rewrites imported paths)
      out.push(p(document, a));
      return;
    }
    out.push(content);
    // a panel of labels and link-only lists (Archive): www's link lists, bold without underline
    if (isLinkListPanel(panelParts(content))) out.push(block(document, 'Section Metadata', [['style', 'link-lists']]));
  });
  out.push(hr(document));
  element.replaceWith(frag(document, out));
}
