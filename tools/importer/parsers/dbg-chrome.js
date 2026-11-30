/* eslint-disable */
/* global WebImporter */
/*
 * The chrome documents of the group site, as the German /nav, /footer and /fragments/sidebar-contact-*
 * have them (blocks/header/header.js and blocks/footer/footer.js read them):
 *   nav:    1 brand link | 2 meta links, language list | 3 tools (search links, account links,
 *           Eye-Able, menu) | 4 the menu tree (top item > column > link) | 5 flyout teasers per top
 *           item (h2, picture, h3, text, CTA) | metadata Robots noindex
 *   footer: 1 link columns (h3 + links) | 2 brand band (h2, logo links, more link) | 3 legal links and
 *           "back to top" | 4 the floating sidebar (h2 label, button picture, then picture + link items
 *           or contact groups) | metadata Robots noindex
 *   sidebar contact: the contact groups of a page's sidebar | metadata Robots noindex
 * Each builder returns the document's sections as arrays of nodes.
 */
import { text, image } from './utils.js';

const LABELS = {
  de: { account: 'Konto', eyeable: 'Eye-Able', menu: 'Menü', search: 'Suchen', top: 'Nach oben' },
  en: { account: 'Account', eyeable: 'Eye-Able', menu: 'Menu', search: 'Search', top: 'Back to top' },
};

const el = (document, tag, ...kids) => { const e = document.createElement(tag); kids.forEach((k) => k && e.append(k)); return e; };
const a = (document, href, label) => { const l = document.createElement('a'); l.href = href; l.textContent = label; return l; };
const li = (document, ...kids) => el(document, 'li', ...kids);
const p = (document, ...kids) => el(document, 'p', ...kids);
const imgP = (document, img) => { const i = image(img, document); return i ? p(document, i) : null; };
const metadata = (document) => WebImporter.Blocks.getMetadataBlock(document, { Robots: 'noindex' });

/* ---------- nav ---------- */

function burgerTree(document, root) {
  const levels = [...root.querySelectorAll('.main-navigation-burger-flyout .fly-out-outer-container')];
  const byParent = new Map();
  levels.forEach((c) => {
    const back = c.querySelector(':scope > .main-navigation-button__back a[href]');
    if (back) byParent.set(back.getAttribute('href'), c);
  });
  const top = levels.find((c) => c.getAttribute('data-js-level') === '0') || levels[0];
  const label = (n) => text(n.querySelector('p') || n);
  const ul = document.createElement('ul');
  const teasers = [];
  [...(top?.children || [])].forEach((item) => {
    if (item.matches('a[href]')) { ul.append(li(document, a(document, item.getAttribute('href'), label(item)))); return; }
    if (!item.matches('button')) return;
    // a top item: its level-1 container is the one whose back link has the item's label
    const level1 = levels.find((c) => c.getAttribute('data-js-level') === '1' && text(c.querySelector(':scope > .main-navigation-button__back a')) === label(item));
    // its sub-item containers (level 2) follow it in page order, up to the next level-1 container
    const start = levels.indexOf(level1);
    const end = levels.findIndex((c, k) => k > start && c.getAttribute('data-js-level') === '1');
    const subs = levels.slice(start + 1, end < 0 ? undefined : end);
    if (!level1) return;
    const back = level1.querySelector(':scope > .main-navigation-button__back a');
    const node = li(document, a(document, back.getAttribute('href'), label(item)));
    const cols = document.createElement('ul');
    [...level1.children].forEach((sub) => {
      if (sub.matches('.main-navigation-button__back, .main-navigation-button__overview')) return;
      if (sub.matches('a[href].main-navigation-button')) { cols.append(li(document, a(document, sub.getAttribute('href'), label(sub)))); return; }
      if (!sub.matches('button.main-navigation-button')) return;
      const level2 = subs.find((c) => text(c.querySelector(':scope > .main-navigation-button__back a')) === label(sub));
      const subBack = level2?.querySelector(':scope > .main-navigation-button__back a');
      const col = li(document, a(document, subBack?.getAttribute('href') || '#', label(sub)));
      const links = document.createElement('ul');
      [...(level2?.children || [])].forEach((x) => {
        if (x.matches('a[href].main-navigation-button:not(.main-navigation-button__overview)')) links.append(li(document, a(document, x.getAttribute('href'), label(x))));
      });
      if (links.children.length) col.append(links);
      cols.append(col);
    });
    if (cols.children.length) node.append(cols);
    ul.append(node);
    // the flyout teaser of this top item (desktop flyout markup, matched by its headline link)
    const card = [...root.querySelectorAll('.fly-out-teaser-card')]
      .find((c) => c.closest('.fly-out-outer-container')?.querySelector('.fly-out-headline')?.getAttribute('href') === back.getAttribute('href'));
    if (card) {
      teasers.push(el(document, 'h2', label(item)));
      const pic = imgP(document, card.querySelector('img'));
      if (pic) teasers.push(pic);
      const h = text(card.querySelector('h3'));
      if (h) teasers.push(el(document, 'h3', h));
      card.querySelectorAll('.teaser-text p').forEach((x) => { if (text(x)) teasers.push(p(document, text(x))); });
      const cta = card.querySelector('.teaser-external-links a[href]');
      if (cta) teasers.push(p(document, el(document, 'strong', a(document, cta.getAttribute('href'), text(cta)))));
    }
  });
  return { ul, teasers };
}

export function navSections(document, root, lang) {
  const t = LABELS[lang];
  const logo = root.querySelector('#header-content a[href]');
  const brand = [p(document, a(document, logo?.getAttribute('href') || '/', logo?.querySelector('img')?.getAttribute('alt') || 'Deutsche Börse Group'))];
  const meta = document.createElement('ul');
  root.querySelectorAll('ul.nav-meta.entityMetaNav > li:not(.dropdown) > a[href]').forEach((x) => meta.append(li(document, a(document, x.getAttribute('href'), text(x)))));
  const langs = document.createElement('ul');
  // the page's own language first (the header marks the first as current)
  const seenLang = new Set();
  [...root.querySelectorAll('ul.languageSwitch a[href]')]
    .filter((x) => !seenLang.has(text(x)) && seenLang.add(text(x)))
    .sort((x, y) => Number(text(y).toLowerCase() === lang) - Number(text(x).toLowerCase() === lang))
    .forEach((x) => langs.append(li(document, a(document, x.getAttribute('href'), text(x)))));
  const tools = document.createElement('ul');
  const search = li(document, text(root.querySelector('.header-icons .search button')) || t.search);
  const forms = document.createElement('ul');
  root.querySelectorAll('ul.nav-search form[action]').forEach((f) => {
    const input = f.querySelector('input[name]');
    const href = `${f.getAttribute('action')}?${input?.getAttribute('name') || 'query'}=${f.getAttribute('target') === '_blank' ? '#_blank' : ''}`;
    forms.append(li(document, a(document, href, input?.getAttribute('placeholder') || '')));
  });
  search.append(forms);
  tools.append(search);
  const account = li(document, t.account);
  const accLinks = document.createElement('ul');
  root.querySelectorAll('.header-icons .account .popover a[href]').forEach((x) => accLinks.append(li(document, a(document, x.getAttribute('href'), text(x)))));
  account.append(accLinks);
  tools.append(account, li(document, t.eyeable), li(document, t.menu));
  const { ul, teasers } = burgerTree(document, root);
  return [brand, [meta, langs], [tools], [ul], teasers, [metadata(document)]];
}

/* ---------- footer ---------- */

function contactGroups(document, root) {
  const out = [];
  root.querySelectorAll('.contact-block').forEach((box) => {
    const sub = text(box.querySelector('.teaser-content-subTitle'));
    if (sub) out.push(el(document, 'h3', sub));
    const loc = text(box.querySelector('.teaser-location-code'));
    if (loc) out.push(p(document, loc));
    box.querySelectorAll('.teaser-icon-tel_fax_time, .teaser-content-link, a.text-button, .teaser-icon-link').forEach((line) => {
      if (line.matches('a') && line.closest('.teaser-icon-tel_fax_time')) return;
      const link = line.querySelector('a[href]');
      if (link) out.push(p(document, a(document, link.getAttribute('href'), text(link))));
      else if (text(line)) out.push(p(document, text(line)));
    });
  });
  return out;
}

export function sidebarContact(document, root) {
  const contact = [...root.querySelectorAll('.pe05-sidebar > div')].find((d) => d.querySelector('.sidebar-Contact-teaser-box'));
  return [contact ? contactGroups(document, contact) : [], [metadata(document)]];
}

export function footerSections(document, root) {
  const cols = [];
  root.querySelectorAll('section.dbg-footer-content-section .teaser-links-list-and-icons-container').forEach((c) => {
    const h = text(c.querySelector('h3'));
    if (!h) return;
    cols.push(el(document, 'h3', h));
    const ul = document.createElement('ul');
    c.querySelectorAll('a[href]').forEach((x) => ul.append(li(document, a(document, x.getAttribute('href'), text(x.querySelector('.link-list-title')) || text(x)))));
    cols.push(ul);
  });
  const brands = [];
  const band = [...root.querySelectorAll('section.dbg-footer-content-section .row-two-slots, section.dbg-footer-content-section .row-one-slot')].find((r) => r.querySelector('.mosaic-icon-grid'));
  if (band) {
    brands.push(el(document, 'h2', text(band.querySelector('.row-slot-title'))));
    const ul = document.createElement('ul');
    band.querySelectorAll('.mosaic-icon-grid a[href]').forEach((x) => {
      const pic = image(x.querySelector('img'), document);
      const item = li(document);
      if (pic) item.append(pic, ' ');
      item.append(a(document, x.getAttribute('href'), x.querySelector('img')?.getAttribute('alt') || text(x)));
      ul.append(item);
    });
    brands.push(ul);
    const more = [...band.querySelectorAll('a[href]')].find((x) => !x.closest('.mosaic-icon-grid') && text(x));
    if (more) brands.push(p(document, a(document, more.getAttribute('href'), text(more))));
  }
  const legal = document.createElement('ul');
  root.querySelectorAll('#footer ul#nav-footer a[href]').forEach((x) => legal.append(li(document, a(document, x.getAttribute('href'), text(x)))));
  const top = root.querySelector('#footer .nav-top a');
  const strip = [legal, p(document, a(document, '#top', text(top) || 'Nach oben'))];
  const side = [];
  root.querySelectorAll('.pe05-sidebar > div').forEach((tool) => {
    const label = text(tool.querySelector('.sidebar-button-title'));
    if (!label) return;
    side.push(el(document, 'h2', label));
    const pic = imgP(document, tool.querySelector('.sidebar-picture-icon'));
    if (pic) side.push(pic);
    if (tool.querySelector('.sidebar-Contact-teaser-box')) { side.push(...contactGroups(document, tool)); return; }
    const ul = document.createElement('ul');
    tool.querySelectorAll('a.sidebar-social-media-link[href]').forEach((x) => {
      const img = x.querySelector('img');
      const item = li(document);
      const i = image(img, document);
      if (i) item.append(i, ' ');
      item.append(a(document, x.getAttribute('href'), img?.getAttribute('alt') || text(x)));
      ul.append(item);
    });
    if (ul.children.length) side.push(ul);
    const all = tool.querySelector('.sticky-sidebar-allChannels a[href]');
    if (all) side.push(p(document, a(document, all.getAttribute('href'), text(all))));
  });
  return [cols, brands, strip, side, [metadata(document)]];
}
