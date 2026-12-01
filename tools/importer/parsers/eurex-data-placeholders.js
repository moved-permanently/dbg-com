/* eslint-disable */
/* global WebImporter */
/**
 * Search apps of www.eurex.com -> placeholders for the data blocks another team builds
 * (docs/api/README.md). Until those blocks exist they render as plain divs.
 *   product search (search field, filters, results table) -> instrument-search | scope | eurex
 *   circulars search (search field, filter, results, pagination) -> news-feed | source | eurex-circulars
 *   the same app on the site search page (/ex-en/search/...) -> site-search | brand | eurex
 *   the same app listing a page's documents (Eurex Rules & Regulations: entries with an effective
 *   date and a download) -> the intro text and a plain list, authorable: per entry the title
 *   linking to its page, the date and category, and the download
 */
import { dataBlock, frag, link, p, txt } from './eurex-utils.js';

export function productSearch(element, { document }) {
  element.replaceWith(dataBlock(document, 'Instrument-search', [['scope', 'eurex']]));
}

export function circulars(element, { document, params }) {
  // the same search app runs the source's site search (/ex-en/search/...): there it becomes
  // the site-search block, limited to Eurex pages by default
  if (/\/ex-en\/search\//.test(new URL(params.originalURL || 'https://x/').pathname)) {
    element.replaceWith(dataBlock(document, 'Site-search', [['brand', 'eurex']]));
    return;
  }
  // per entry its title; the browser splits the source's link-in-link, so the entry link, the
  // date and the download are looked up around the title
  const titles = [...element.querySelectorAll('.search-result-download-content .search-result-description')];
  if (titles.length && !/\/find\/circulars/.test(new URL(params.originalURL || 'https://x/').pathname)) {
    const out = [...element.querySelectorAll('.on-site-search-detail-text p')]
      .filter((x) => txt(x)).map((x) => p(document, txt(x)));
    const ul = document.createElement('ul');
    titles.forEach((t) => {
      const title = txt(t);
      const a = t.closest('a.teasable-search-result-link');
      if (!title || !a) return;
      const content = t.closest('.search-result-content') || t.parentElement;
      const li = document.createElement('li');
      li.append(link(document, a.getAttribute('href'), title));
      const tags = [txt(content.querySelector('.search-result-date')),
        txt(content.querySelector('.search-result-tagline')).replace(/^Rules and Regulations \| /, '')].filter(Boolean);
      if (tags.length) li.append(` (${tags.join(', ')})`);
      const dl = t.closest('.search-result-download-content').querySelector('a.search-result-download[href]');
      if (dl) {
        const ext = (dl.getAttribute('href').match(/\.(\w+)$/) || [])[1];
        li.append(' – ', link(document, dl.getAttribute('href'), ext ? `Download (${ext.toUpperCase()})` : 'Download'));
      }
      ul.append(li);
    });
    out.push(ul);
    element.replaceWith(frag(document, out));
    return;
  }
  element.replaceWith(dataBlock(document, 'News-feed', [['source', 'eurex-circulars']]));
}
