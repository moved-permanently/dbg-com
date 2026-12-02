/* eslint-disable */
/* global WebImporter */
/**
 * Import script for the Eurex header and footer documents of dbg-eurex (/nav and /footer), read
 * from a www.eurex.com page that is not imported itself (urls-eurex-chrome.txt: /ex-en/find/contact-us),
 * so the run does not share its URL with an imported page. They follow the section contract of the dbg-com header and
 * footer blocks (blocks/header/header.js, blocks/footer/footer.js), so those blocks render the
 * Eurex chrome unchanged; the Eurex look comes from CSS under body.eurex.
 *
 * /nav     1 brand link | 2 meta list + language list | 3 tools (search with its two forms)
 *          | 4 primary navigation (top item > column > link) from the mega menu
 * /footer  1 link columns (h3 + list) | 2 "A member of" (h2, brand link list, Deutsche Börse
 *          Group logo link) | 3 legal links
 * Bundle: aem-import-bundle.sh --importjs tools/importer/import-eurex-chrome.js
 */
import { imageSrc, rewriteHref } from './transformers/eurex-cleanup.js';
import { importLang, importWords } from './parsers/eurex-utils.js';

const SOURCE = 'https://www.eurex.com';
const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

/**
 * per language (order 137: German Eurex from a German page, urls-eurex-chrome-de.txt): the home,
 * the meta link, the language links (the header's EN/DE switch points them at the twin), the
 * search label and page, the overview page of top items without an own page on the source
 * (buttons), and the document paths
 */
const CHROME = {
  en: {
    home: '/ex-en',
    meta: ['/ex-en/find/contact-us', 'Contact us'],
    // the English nav keeps its DE link to www as it was (order 137: /ex-en content unchanged; the
    // header's switch points it at the German twin from the language map)
    langs: [['/ex-en', 'EN'], ['https://www.eurex.com/ex-de', 'DE', true]],
    search: 'Search',
    searchPage: '/ex-en/find/search',
    top: {
      Markets: '/ex-en/markets',
      Trade: '/ex-en/trade',
      Clear: '/ex-en/clear',
      Data: '/ex-en/data',
      Support: '/ex-en/support',
      'Rules & Regs': '/ex-en/rules-regs',
      Find: '/ex-en/find',
    },
    nav: '/nav',
    footer: '/footer',
    group: 'https://deutsche-boerse.goeslive.today/dbg-en',
    news: '/ex-en/find/news-center',
  },
  de: {
    home: '/ex-de',
    meta: ['/ex-de/ressourcen/kontakte-de', 'Kontakt'],
    langs: [['/ex-en', 'EN'], ['/ex-de', 'DE']],
    search: 'Suche',
    searchPage: '/ex-de/suche',
    top: {
      Märkte: '/ex-de/maerkte',
      Handel: '/ex-de/handel',
      Clear: 'https://www.eurex.com/ex-en/clear',
      Daten: '/ex-de/marktdaten',
      Support: '/ex-de/support',
      'Rules & Regs': '/ex-de/rules-regs-de',
      Find: '/ex-de/ressourcen',
    },
    nav: '/ex-de/nav',
    footer: '/ex-de/footer',
    group: 'https://deutsche-boerse.goeslive.today/dbg-de',
    news: '/ex-de/ressourcen/news',
  },
};

/**
 * the Deutsche Börse Group logo of the footer, already in DA media (the English footer's): the
 * German footer reads the same logo from www, and no image may come from www
 */
const GROUP_LOGO = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media/eurex-dbg-logo.png';

/** www's German footer links its News item to an error page (/error/nocontext/…): our news page */
const footerHref = (href, c) => (/\/error\/nocontext\//.test(href || '') ? c.news : href);

function a(document, href, text, raw = false) {
  const el = document.createElement('a');
  el.href = raw ? href : rewriteHref(href);
  el.textContent = text;
  return el;
}

function li(document, ...children) {
  const el = document.createElement('li');
  children.forEach((c) => el.append(c));
  return el;
}

function p(document, child) {
  const el = document.createElement('p');
  el.append(child);
  return el;
}

function section(document, nodes) {
  const div = document.createElement('div');
  nodes.forEach((n) => div.append(n));
  return div;
}

function buildNav(document, c = CHROME.en) {
  const root = document.createElement('div');
  const sections = [];

  sections.push([p(document, a(document, c.home, 'Eurex'))]);

  const meta = document.createElement('ul');
  meta.append(li(document, a(document, c.meta[0], c.meta[1])));
  const lang = document.createElement('ul');
  lang.append(...c.langs.map(([href, label, raw]) => li(document, a(document, href, label, raw))));
  sections.push([meta, lang]);

  // tools: search (site search + product search, as in the source's search overlay)
  const tools = document.createElement('ul');
  const forms = [...document.querySelectorAll('header form.search-form, form.search-form')];
  const seen = new Set();
  const searches = document.createElement('ul');
  forms.forEach((f) => {
    const input = f.querySelector('input');
    const action = f.getAttribute('action');
    if (!input || !action || seen.has(action)) return;
    seen.add(action);
    const target = rewriteHref(action);
    // our search page (site-search block) reads ?q=, the source's search reads ?query=
    const name = target === c.searchPage ? 'q' : (input.getAttribute('name') || 'query');
    const href = `${target}?${name}=`;
    const link = document.createElement('a');
    link.href = href;
    link.textContent = input.getAttribute('placeholder') || c.search;
    searches.append(li(document, link));
  });
  const search = li(document, p(document, document.createTextNode(c.search)));
  search.append(searches);
  tools.append(search);
  sections.push([tools]);

  // primary navigation: main points (buttons or links) and their fly-outs
  const nav = document.createElement('ul');
  document.querySelectorAll('.main-navigation-header-points-container > .main-navigation-point').forEach((pt) => {
    const label = txt(pt);
    const id = pt.getAttribute('data-main-navigation-point');
    const href = pt.getAttribute('href') || c.top[label] || '#';
    const top = li(document, p(document, a(document, href, label)));
    const fly = id && document.querySelector(`.fly-out-outer-container[data-sub-navigation-points="${id}"]`);
    if (fly) {
      const cols = document.createElement('ul');
      fly.querySelectorAll('.sub-navigation-points-container').forEach((col) => {
        const head = col.querySelector(':scope > a.sub-navigation-point');
        const headLabel = head ? txt(head) : txt(col.querySelector('.sub-navigation-point'));
        if (!headLabel) return;
        const c = li(document, p(document, head ? a(document, head.getAttribute('href'), headLabel) : document.createTextNode(headLabel)));
        const links = document.createElement('ul');
        col.querySelectorAll('a.sub-sub-navigation-point').forEach((s) => links.append(li(document, a(document, s.getAttribute('href'), txt(s)))));
        if (links.children.length) c.append(links);
        cols.append(c);
      });
      if (cols.children.length) top.append(cols);
    }
    nav.append(top);
  });
  sections.push([nav]);

  sections.forEach((nodes, i) => {
    if (i) root.append(document.createElement('hr'));
    root.append(section(document, nodes));
  });
  return root;
}

function buildFooter(document, c = CHROME.en, lang = 'en') {
  const root = document.createElement('div');
  const sections = [];

  const cols = [];
  document.querySelectorAll('.dbx-footer-main__block').forEach((b) => {
    const h = document.createElement('h3');
    h.textContent = txt(b.querySelector('h2, .dbx-footer-main__list-title'));
    const ul = document.createElement('ul');
    b.querySelectorAll('li a').forEach((l) => ul.append(li(document, a(document, footerHref(l.getAttribute('href'), c), txt(l)))));
    cols.push(h, ul);
  });
  sections.push(cols);

  // "A member of" + Deutsche Börse Group logo + the group's brands
  const member = document.querySelector('.dbx-card--footer-logo');
  const brands = [];
  const h2 = document.createElement('h2');
  h2.textContent = txt(member && member.querySelector('h2')) || importWords(lang).memberOf;
  brands.push(h2);
  const navs = [...document.querySelectorAll('.dbx-footer-nav')];
  const brandList = document.createElement('ul');
  if (navs[0]) navs[0].querySelectorAll('a').forEach((l) => brandList.append(li(document, a(document, l.getAttribute('href'), txt(l)))));
  brands.push(brandList);
  const logo = member && member.querySelector('img');
  if (logo) {
    const img = document.createElement('img');
    img.src = c === CHROME.en ? imageSrc(new URL(logo.getAttribute('src'), SOURCE).href) : GROUP_LOGO;
    img.alt = 'Deutsche Börse Group';
    const link = document.createElement('a');
    // the group page is on the showcase (the other host): order 61, the readiness check FAILs on
    // www links to pages the showcase has
    link.href = c.group;
    link.append(img);
    brands.push(p(document, link));
  }
  sections.push(brands);

  const legal = document.createElement('ul');
  if (navs[1]) navs[1].querySelectorAll('a').forEach((l) => legal.append(li(document, a(document, l.getAttribute('href'), txt(l)))));
  sections.push([legal]);

  sections.forEach((nodes, i) => {
    if (i) root.append(document.createElement('hr'));
    root.append(section(document, nodes));
  });
  return root;
}

export default {
  transform: ({ document, url, params }) => {
    const lang = importLang(params.originalURL || url);
    const c = CHROME[lang];
    const nav = buildNav(document, c);
    const footer = buildFooter(document, c, lang);
    [nav, footer].forEach((el) => WebImporter.rules.adjustImageUrls(el, url, params.originalURL));
    return [
      { element: nav, path: c.nav, report: { title: 'nav' } },
      { element: footer, path: c.footer, report: { title: 'footer' } },
    ];
  },
};
