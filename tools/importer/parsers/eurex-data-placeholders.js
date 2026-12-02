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
 *   the contact search (Addresses: 107 contacts on five result pages) and the market-maker lists
 *   (company, Market Maker ID, contact, products) -> contact cards with every entry of all result
 *   pages (read during import), authorable
 *   the media grid (News Center media: thumbnail, title, length and date, description) -> cards
 *   (teaser-grid cols-3) with every entry of all result pages
 *   document lists read all their result pages too (Webcast replays: 43 on 4 pages); an entry
 *   without its own page (Forms) keeps its title as text next to its download
 */
import {
  block, dataBlock, frag, importWords, link, p, txt,
} from './eurex-utils.js';
import chartParser from './eurex-chart.js';

/**
 * The result pages to fetch after the first, as www's pageNum (from 0: page 2 is 1): every page up
 * to the last www links (its pagination shows 1-5 and the last), at most `cap` pages with the
 * first (order 137)
 */
export function resultPageNums(nums, cap = 10) {
  const last = Math.min(Math.max(0, ...nums), cap - 1);
  return Array.from({ length: Math.max(0, last) }, (_, i) => i + 1);
}

const PAGE_LINK = '[data-js-search-link*="pageNum="]';
const pageNumOf = (href) => +((/[?&]pageNum=(\d+)/.exec(href || '') || [])[1] || 0);

/** the source's result pages after the first (pagination buttons), read synchronously, in order */
function otherResultPages(element) {
  const links = [...new Set([...element.querySelectorAll(PAGE_LINK)].map((b) => b.getAttribute('data-js-search-link')))];
  if (!links.length) return [];
  return resultPageNums(links.map(pageNumOf)).map((n) => {
    const href = links[0].replace(/([?&]pageNum=)\d+/, `$1${n}`);
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', new URL(href, 'https://www.eurex.com').href, false);
      xhr.send();
      return xhr.status === 200 ? new DOMParser().parseFromString(xhr.responseText, 'text/html') : null;
    } catch (e) { return null; }
  }).filter(Boolean);
}

/** the number in www's result counter ("130.524 Ergebnisse", "3,963 results"); 0 without one */
export function resultTotal(text) {
  const m = /([\d.,]+)\s*(Ergebnisse|results)/i.exec(String(text || ''));
  return m ? +m[1].replace(/[.,]/g, '') || 0 : 0;
}

/** at most this many entries of a list (Production Newsboard: 100 per www page, 3,963 in all) */
const MAX_ENTRIES = 100;

/** a list showing fewer entries than www has: a line to all its results on www, in the page language */
function moreOnWww(document, element, params, shown) {
  const counter = txt(element.querySelector('.result-counter')) || txt(element);
  const total = resultTotal(counter);
  if (!total || total <= shown || !params.originalURL) return [];
  const count = (/([\d.,]+)\s*(Ergebnisse|results)/i.exec(counter) || [])[1] || '';
  const a = link(document, params.originalURL, importWords(params.lang).allOnWww(count));
  a.setAttribute('data-eurex-source', ''); // www's list itself, not our copy of the page
  return [p(document, a)];
}

/** the list's intro text and its "complete list" download (Market makers: csv), before the entries */
function listIntro(document, element, params = {}) {
  // charts in the intro (Equity Index Dividend Options: traded contracts and open interest, order
  // 156) become chart blocks where they stand, as everywhere else; they were left out
  element.querySelectorAll('.on-site-search-detail-text .dbx-chart').forEach((c) => {
    const holder = document.createElement('div');
    holder.setAttribute('data-intro-chart', '');
    c.replaceWith(holder);
    holder.append(c);
    chartParser(c, { document, params });
  });
  const out = [];
  element.querySelectorAll('.on-site-search-detail-text').forEach((d) => {
    d.querySelectorAll('p, div[data-intro-chart]').forEach((x) => {
      if (x.matches('div[data-intro-chart]')) { out.push(...x.childNodes); return; }
      if (x.closest('div[data-intro-chart]')) return;
      if (txt(x)) out.push(p(document, txt(x)));
    });
  });
  element.querySelectorAll('.on-site-search-download-all-container').forEach((c) => {
    const a = c.querySelector('a.on-site-search-download-all[href]');
    const label = txt(c.querySelector('p'));
    if (!a) return;
    const para = p(document, label ? `${label}: ` : '');
    para.append(link(document, a.getAttribute('href'), /csv/i.test(`${label} ${a.getAttribute('href')}`) ? 'Download (CSV)' : 'Download'));
    out.push(para);
  });
  return out;
}

/** a contact entry of the contact search -> one contact card cell */
/**
 * a member entry of the participant lists (3rd-party information providers: company, LEI, then
 * per service its member ID, the service name and the address) -> one contact card cell
 */
function participantCell(document, entry) {
  const cell = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = txt(entry.querySelector('.search-result-description'));
  cell.append(p(document, strong));
  entry.querySelectorAll('.search-result-contact-lei, .search-result-member-id, .search-result-summary, .search-result-name')
    .forEach((x) => {
      if (!x.classList.contains('search-result-name')) { if (txt(x)) cell.append(p(document, txt(x))); return; }
      // the address: lines split at the source's line breaks; phone and fax lines on their own
      x.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      const lines = x.textContent.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const phones = lines.filter((l) => /^[TF] /.test(l));
      const address = lines.filter((l) => !/^[TF] /.test(l)).join(', ');
      if (address) cell.append(p(document, address));
      phones.forEach((l) => cell.append(p(document, l)));
    });
  return cell;
}

/** the lines of an element, split at its line breaks */
function lines(el) {
  el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return el.textContent.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** a phone line ("T +49 …") as a tel: link, other text as it is */
function phoneOrText(document, t) {
  const num = (t.match(/\+[\d\s()-]{6,}/) || [])[0];
  return num ? link(document, `tel:${num.replace(/\(0\)/g, '').replace(/[^\d+]/g, '')}`, t) : t;
}

/**
 * a broker entry (company, address, then headed groups: "Services offered:" with the services,
 * "Contact for …:" with each contact's name, phone and e-mail) -> one contact card cell
 */
function brokerCell(document, entry) {
  const cell = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = txt(entry.querySelector('.search-result-description'));
  cell.append(p(document, strong));
  let first = true;
  entry.querySelectorAll('.search-result-contactIntro, .search-result-sub-content-headline, .search-result-contact-info')
    .forEach((x) => {
      if (x.classList.contains('search-result-sub-content-headline')) {
        const h = document.createElement('strong');
        h.textContent = txt(x);
        cell.append(p(document, h));
      } else if (x.classList.contains('search-result-contact-info')) {
        const mail = x.querySelector('a[href^="mailto:"]');
        const href = mail ? mail.getAttribute('href') : '';
        if (mail) mail.remove();
        lines(x).forEach((l) => cell.append(p(document, phoneOrText(document, l))));
        if (mail) cell.append(p(document, link(document, href, href.replace(/^mailto:/, ''))));
      } else if (first) {
        cell.append(p(document, lines(x).join(', ')));
      } else if (txt(x)) {
        cell.append(p(document, txt(x)));
      }
      if (x.classList.contains('search-result-contactIntro')) first = false;
    });
  return cell;
}

function contactCell(document, entry) {
  const cell = document.createElement('div');
  entry.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  const name = txt(entry.querySelector('.search-result-description'));
  const intro = txt(entry.querySelector('.search-result-contactIntro'));
  const strong = document.createElement('strong');
  strong.textContent = name || intro;
  cell.append(p(document, strong));
  if (name && intro) cell.append(p(document, intro));
  // market-maker lists: the Market Maker ID and the contact person
  ['.search-result-market-maker-id', '.search-result-name'].forEach((sel) => {
    const x = entry.querySelector(sel);
    if (txt(x)) cell.append(p(document, txt(x)));
  });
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
  // the products a market maker quotes
  entry.querySelectorAll('a.search-result-product[href]').forEach((a) => cell.append(p(document, link(document, a.getAttribute('href'), txt(a)))));
  return cell;
}

export function productSearch(element, { document }) {
  element.replaceWith(dataBlock(document, 'Instrument-search', [['scope', 'eurex']]));
}

/**
 * the page the search app runs on, by its www path, English and German (order 137): the site
 * search (/ex-en/search/…, /ex-de/suche), the news list, the circulars list; else ''
 */
export function listKind(path) {
  const p = String(path || '');
  if (/^\/ex-en\/search\/|^\/ex-de\/suche(\/|$)/.test(p)) return 'search';
  if (/\/find\/news-center\/news\/?$|^\/ex-de\/ressourcen\/news\/?$/.test(p)) return 'news';
  if (/\/find\/circulars|^\/ex-de\/ressourcen\/rundschreiben/.test(p)) return 'circulars';
  return '';
}

/**
 * What a search list without a rule of its own becomes: the circulars pages the live circulars
 * feed; another list its entries as result cards, or nothing when www lists none (order 137)
 */
export function fallbackList({ kind = '', entries = 0 } = {}) {
  if (kind === 'circulars') return 'feed';
  return entries > 0 ? 'cards' : 'empty';
}

/** a plain search result as a card: category, title (linked when www links it), the rest */
function resultCard(document, e) {
  const cell = document.createElement('div');
  const tag = txt(e.querySelector('.search-result-tagline'));
  if (tag) cell.append(p(document, tag));
  const [first, ...more] = [...e.querySelectorAll('.search-result-description')];
  const title = txt(first);
  if (title) {
    const h = document.createElement('h3');
    const href = first.matches('a[href]') ? first.getAttribute('href').trim() : '';
    if (href) h.append(link(document, href, title)); else h.textContent = title;
    cell.append(h);
  }
  more.map((d) => txt(d)).filter((t) => t && t !== title && !title.includes(t))
    .forEach((t) => cell.append(p(document, t)));
  e.querySelectorAll('.dbx-richtext > p').forEach((para) => {
    if (!txt(para) && !para.querySelector('a')) return;
    // a link inside the address (the vendor's e-mail) gets its own line, so its target is the
    // 24 px line of a one-link paragraph (styles/eurex.css; axe target-size on ATEO, Oraise)
    const links = [...para.querySelectorAll(':scope > a')];
    const textOnly = links.length && links.reduce((t, a) => t.replace(txt(a), ''), txt(para)).trim();
    if (!textOnly) { cell.append(para); return; }
    links.forEach((a) => a.remove());
    while (para.lastChild && (para.lastChild.nodeName === 'BR' || !String(para.lastChild.textContent).trim())) {
      para.lastChild.remove();
    }
    cell.append(para, ...links.map((a) => p(document, a)));
  });
  return cell;
}

export function circulars(element, { document, params }) {
  const path = new URL(params.originalURL || 'https://x/').pathname;
  const kind = listKind(path);
  // the same search app runs the source's site search: there it becomes the site-search block,
  // limited to Eurex pages by default
  if (kind === 'search') {
    element.replaceWith(dataBlock(document, 'Site-search', [['brand', 'eurex']]));
    return;
  }
  if (kind === 'news') {
    params.searchResults = true;
    element.replaceWith(dataBlock(document, 'News-feed', [['source', 'eurex-news'], ['limit', '10']]));
    return;
  }
  const CONTACT = '.search-result-contactIntro, .search-result-market-maker-id';
  const MEMBER = '.search-result-member-id, .search-result-contact-lei';
  if (element.querySelector(CONTACT) || element.querySelector(MEMBER)) {
    const entries = [element, ...otherResultPages(element)]
      .flatMap((d) => [...d.querySelectorAll('.teasable-search-result-container')])
      .filter((e) => e.querySelector(CONTACT) || e.querySelector(MEMBER));
    const shownEntries = entries.slice(0, MAX_ENTRIES);
    const cell = (e) => {
      let c;
      if (e.querySelector('.search-result-sub-content-headline')) c = brokerCell(document, e);
      else c = e.querySelector(CONTACT) ? contactCell(document, e) : participantCell(document, e);
      // the entry's category first (Market Makers, Broker, Contact), as on the source's cards
      const tag = txt(e.querySelector('.search-result-tagline'));
      if (tag) c.prepend(p(document, tag));
      return c;
    };
    params.searchResults = true;
    element.replaceWith(frag(document, [...listIntro(document, element, params),
      block(document, 'Teaser-grid (cols-1, contact, results)', shownEntries.map((e) => [cell(e)])),
      ...moreOnWww(document, element, params, shownEntries.length)]));
    return;
  }
  if (element.querySelector('.dbx-search-result__title-media')) {
    const cards = [element, ...otherResultPages(element)]
      .flatMap((d) => [...d.querySelectorAll('.dbx-search-result')])
      .filter((r) => r.querySelector('.dbx-search-result__title-media'))
      .slice(0, MAX_ENTRIES)
      .map((r) => {
        const img = r.querySelector('img');
        const media = document.createElement('div');
        if (img) {
          const pic = document.createElement('img');
          pic.src = new URL(img.getAttribute('src'), 'https://www.eurex.com').href;
          pic.alt = '';
          media.append(pic);
        }
        const body = document.createElement('div');
        const a = r.querySelector('a.dbx-search-result__title-url');
        const h = document.createElement('h3');
        if (a) h.append(link(document, a.getAttribute('href'), txt(r.querySelector('.dbx-search-result__title-media'))));
        else h.textContent = txt(r.querySelector('.dbx-search-result__title-media'));
        body.append(h);
        const date = txt(r.querySelector('.dbx-search-result__date-media'));
        if (date) body.append(p(document, date));
        const desc = txt(r.querySelector('.dbx-search-result__description'));
        if (desc) body.append(p(document, desc));
        return img ? [media, body] : [body];
      });
    params.searchResults = true;
    element.replaceWith(frag(document, [block(document, 'Teaser-grid (cols-3)', cards),
      ...moreOnWww(document, element, params, cards.length)]));
    return;
  }
  // per entry its title; the browser splits the source's link-in-link, so the entry link, the
  // date and the download are looked up around the title
  const isList = element.querySelector('.search-result-download-content .search-result-description')
    && kind !== 'circulars';
  const titles = isList ? [element, ...otherResultPages(element)]
    .flatMap((d) => [...d.querySelectorAll('.search-result-download-content .search-result-description')])
    .slice(0, MAX_ENTRIES) : [];
  if (titles.length) {
    const out = listIntro(document, element, params);
    const rows = [];
    titles.forEach((t) => {
      const title = txt(t);
      // a download without its own page (statistics, trade files) keeps its title as text
      const a = t.closest('a.teasable-search-result-link');
      if (!title) return;
      const content = t.closest('.search-result-content') || t.parentElement;
      const cell = document.createElement('div');
      const tag = txt(content.querySelector('.search-result-tagline'));
      if (tag) cell.append(p(document, tag));
      const h = document.createElement('h3');
      const href = a ? (a.getAttribute('href') || '').trim() : '';
      if (href) h.append(link(document, href, title)); else h.textContent = title;
      cell.append(h);
      const date = txt(content.querySelector('.search-result-date'));
      if (date) cell.append(p(document, date));
      const dl = t.closest('.search-result-download-content').querySelector('a.search-result-download[href]');
      if (dl) {
        const ext = (dl.getAttribute('href').match(/\.(\w+)$/) || [])[1];
        cell.append(p(document, link(document, dl.getAttribute('href'), ext ? `Download (${ext.toUpperCase()})` : 'Download')));
      }
      rows.push([cell]);
    });
    params.searchResults = true;
    out.push(block(document, 'Teaser-grid (cols-1, results)', rows), ...moreOnWww(document, element, params, rows.length));
    element.replaceWith(frag(document, out));
    return;
  }
  const entries = kind === 'circulars' ? [] : [element, ...otherResultPages(element)]
    .flatMap((d) => [...d.querySelectorAll('.teasable-search-result-container')])
    .slice(0, MAX_ENTRIES);
  const shape = fallbackList({ kind, entries: entries.length });
  if (shape === 'empty') {
    // www lists nothing here (Anleihen: 0 Ergebnisse): no feed of other content in its place
    element.replaceWith(frag(document, listIntro(document, element, params)));
    return;
  }
  params.searchResults = true;
  if (shape === 'cards') {
    element.replaceWith(frag(document, [...listIntro(document, element, params),
      block(document, 'Teaser-grid (cols-1, results)', entries.map((e) => [resultCard(document, e)])),
      ...moreOnWww(document, element, params, entries.length)]));
    return;
  }
  element.replaceWith(dataBlock(document, 'News-feed', [['source', 'eurex-circulars']]));
}
