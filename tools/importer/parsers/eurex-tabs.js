/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-tabs -> tabs (panels): one row per label, then one section per panel (the block moves the
 * next N sections in). Nested Eurex components in the panels are converted (news-list, table,
 * accordion, further-information). On futures product pages the quotes app becomes a
 * `futures-prices` placeholder; panels the source fills by script ("loading...") link to the source.
 */
import {
  block, convertInner, frag, futuresPrices, heading, hr, link, p, txt,
} from './eurex-utils.js';
import chartParser from './eurex-chart.js';
import cardRowParser from './eurex-card-row.js';

/** products the /api/market/eurex/futures endpoint answers (docs/api/README.md) */
const QUOTED = ['FDAX', 'FESX', 'FGBL'];

export default function parse(element, { document, params }) {
  const labels = [...element.querySelectorAll('.dbx-tabs__tab-list li')].map(txt).filter(Boolean);
  const panels = [...element.querySelectorAll('.dbx-tabs__tab-panel')]
    .filter((pn) => !pn.parentElement.closest('.dbx-tabs__tab-panel'));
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
      // futures (Eurex codes F...) get the futures-prices data block; the quotes API knows FDAX
      // and FESX, other futures and all options keep a link to the source's live quotes
      const sourceLink = () => {
        const a = link(document, source, `${labels[i]} on www.eurex.com`);
        a.setAttribute('data-eurex-source', '');
        return p(document, a);
      };
      // only for the futures the API answers: FBEU (Euro-EU Bond Futures) got the block and a 404
      // in the console (best practices 96 on the preview); the others link to the source's quotes
      if (QUOTED.includes(product)) out.push(...futuresPrices(document, product));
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
        chartParser(c, { document });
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
      const a = link(document, source, `${labels[i]} on www.eurex.com`);
      a.setAttribute('data-eurex-source', ''); // keep the source URL (cleanup rewrites imported paths)
      out.push(p(document, a));
      return;
    }
    out.push(content);
  });
  out.push(hr(document));
  element.replaceWith(frag(document, out));
}
