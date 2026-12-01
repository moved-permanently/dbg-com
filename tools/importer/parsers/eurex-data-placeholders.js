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
 *   the News Center news list (/ex-en/find/news-center/news) -> news-feed | source | eurex-news,
 *   limit 10 (live from www, as the source page)
 *   the contact search (Addresses: 107 contacts on five result pages) -> contact cards with every
 *   contact of all result pages (read during import), authorable
 */
import {
  block, dataBlock, frag, link, p, txt,
} from './eurex-utils.js';

/** the source's result pages after the first (pagination buttons), read synchronously */
function otherResultPages(element) {
  const links = [...new Set([...element.querySelectorAll('[data-js-search-link*="pageNum="]')]
    .map((b) => b.getAttribute('data-js-search-link')))];
  return links.map((href) => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', new URL(href, 'https://www.eurex.com').href, false);
      xhr.send();
      return xhr.status === 200 ? new DOMParser().parseFromString(xhr.responseText, 'text/html') : null;
    } catch (e) { return null; }
  }).filter(Boolean);
}

/** a contact entry of the contact search -> one contact card cell */
function contactCell(document, entry) {
  const cell = document.createElement('div');
  entry.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  const name = txt(entry.querySelector('.search-result-description'));
  const intro = txt(entry.querySelector('.search-result-contactIntro'));
  const strong = document.createElement('strong');
  strong.textContent = name || intro;
  cell.append(p(document, strong));
  if (name && intro) cell.append(p(document, intro));
  entry.querySelectorAll('.search-result-printAdress').forEach((x) => { if (txt(x)) cell.append(p(document, txt(x))); });
  // the source nests a div in the service-times p: the browser closes the p, the div follows it
  entry.querySelectorAll('.search-result-serviceTimes p, .search-result-serviceTimes + div p').forEach((x) => {
    if (txt(x)) cell.append(p(document, txt(x)));
  });
  entry.querySelectorAll('.search-result-communications').forEach((x) => {
    const t = txt(x);
    const num = (t.match(/\+[\d\s()-]{6,}/) || [])[0];
    if (num) cell.append(p(document, link(document, `tel:${num.replace(/[^\d+]/g, '')}`, t)));
    else if (t) cell.append(p(document, t));
  });
  entry.querySelectorAll('a.search-result-email[href^="mailto:"]').forEach((a) => cell.append(p(document, link(document, a.getAttribute('href'), txt(a)))));
  return cell;
}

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
  const path = new URL(params.originalURL || 'https://x/').pathname;
  if (/\/find\/news-center\/news\/?$/.test(path)) {
    element.replaceWith(dataBlock(document, 'News-feed', [['source', 'eurex-news'], ['limit', '10']]));
    return;
  }
  if (element.querySelector('.search-result-contactIntro')) {
    const entries = [element, ...otherResultPages(element)]
      .flatMap((d) => [...d.querySelectorAll('.teasable-search-result-container')])
      .filter((e) => e.querySelector('.search-result-contactIntro'));
    element.replaceWith(block(document, 'Teaser-grid (cols-4, contact)', entries.map((e) => [contactCell(document, e)])));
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
