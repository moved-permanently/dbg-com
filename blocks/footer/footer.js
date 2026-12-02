import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';
import { chromePath } from '../../scripts/lang.js';
import { addLinkContext } from '../../scripts/link-context.js';

/*
 * Deutsche Börse Group footer — template-slotted from the gated prototype chrome
 * (canon.css .dbg-footer-content-section / #footer / .pe05-sidebar, listing brand mosaic).
 * Reads the /footer document, one section per band:
 *   section 1  link columns: per column an h3 (rendered as h2) followed by a list of links
 *   section 2  "Unsere Marken": h2, a list of logo + brand link items, then the MEHR link
 *              (page metadata `footer-brands: off` hides the band, e.g. on the landing page)
 *   section 3  legal strip: a list of legal links, then the "Nach oben" link
 *   section 4  floating sidebar: per tool an h2 (button label), the button picture, then
 *              either a list of picture + link items (+ an optional "all" link paragraph) or
 *              contact content (h3 starts a contact group; mailto / phone / link lines).
 *              Page metadata `sidebar-contact: /fragments/<doc>` replaces the contact content.
 */

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  });
  children.flat().forEach((c) => { if (c) e.append(c); });
  return e;
}

const icon = (name) => el('i', { class: `icon icon-${name}`, 'aria-hidden': 'true' });

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

// the source site's own host counts as internal (pages not yet migrated link there)
const SOURCE_HOSTS = ['www.deutsche-boerse.com', 'deutsche-boerse.com'];

const isExternal = (href) => {
  try {
    const { host } = new URL(href, window.location);
    return host !== window.location.host && !SOURCE_HOSTS.includes(host);
  } catch (e) {
    return false;
  }
};

const contentOf = (section) => [
  ...(section?.querySelectorAll('.default-content-wrapper > *') || []),
];

/** link list item: internal = arrow + text in <p>, external = external-link icon + text */
function decorateLinkList(ul) {
  ul.classList.add('link-list');
  ul.querySelectorAll(':scope > li').forEach((li) => {
    const a = li.querySelector('a');
    if (!a) return;
    if (li.firstElementChild !== a) li.replaceChildren(a);
    if (isExternal(a.getAttribute('href'))) {
      a.prepend(icon('external-link'), ' ');
    } else {
      const p = el('p');
      p.append(...a.childNodes);
      a.append(icon('arrow-right'), p);
    }
  });
}

function buildColumns(section) {
  const cols = el('div', { class: 'cols' });
  let col = null;
  contentOf(section).forEach((node) => {
    if (/^H[2-6]$/.test(node.tagName)) {
      // a column heading is a top-level part of the footer, as "Unsere Marken" (h2): authored as
      // h3, it would follow a page's h1 directly on pages without an h2 (Lighthouse heading-order)
      let heading = node;
      if (node.tagName === 'H3') {
        heading = document.createElement('h2');
        heading.append(...node.childNodes);
      }
      col = el('div', {}, heading);
      cols.append(col);
    } else if (/^(UL|OL)$/.test(node.tagName)) {
      decorateLinkList(node);
      (col || cols).append(node);
    }
  });
  return cols;
}

function buildBrands(section) {
  const brands = el('div', { class: 'brands' });
  const mosaic = el('ul', { class: 'brand-mosaic' });
  contentOf(section).forEach((node) => {
    if (/^H[1-6]$/.test(node.tagName)) {
      node.classList.add('brands-title');
      brands.append(node);
    } else if (/^(UL|OL)$/.test(node.tagName)) {
      node.querySelectorAll(':scope > li').forEach((li) => {
        const a = li.querySelector('a');
        const pic = li.querySelector('picture, img');
        if (!a) return;
        const name = clean(a.textContent);
        a.setAttribute('aria-label', name);
        a.setAttribute('title', name);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
        const label = el('span', { class: 'brand-name' });
        label.append(...a.childNodes);
        a.append(label);
        if (pic) a.prepend(pic);
        // the link is named by aria-label: the logo's alt (the same name) would be read twice
        // (axe image-redundant-alt on every page), so the picture is decorative here
        a.querySelectorAll('img').forEach((img) => img.setAttribute('alt', ''));
        mosaic.append(el('li', {}, a));
      });
    } else {
      const a = node.querySelector('a');
      if (!a) return;
      a.className = 'more-link';
      // "MEHR" / "MORE" alone names no target: the column's heading as hidden context
      addLinkContext(a, brands.querySelector('.brands-title')?.textContent);
      a.prepend(icon('arrow-right'));
      mosaic.append(el('li', { class: 'brand-more' }, a));
    }
  });
  brands.append(mosaic);
  return brands;
}

function buildLegal(section) {
  const info = el('div', { class: 'footer-info' });
  const top = el('div', { class: 'nav-top' });
  contentOf(section).forEach((node) => {
    if (/^(UL|OL)$/.test(node.tagName)) {
      node.classList.add('nav-footer');
      node.firstElementChild?.classList.add('first');
      info.append(node);
    } else {
      const a = node.querySelector('a');
      if (!a) return;
      a.append(' ', icon('chevron-up'));
      a.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0 });
      });
      top.append(a);
    }
  });
  return el(
    'div',
    { class: 'footer-legal' },
    el('div', { class: 'footer-legal-content' }, el('hr'), info, top),
  );
}

/** contact lines: h3 opens a group; mailto, phone and link lines get their icon */
function buildContact(nodes) {
  const groups = [];
  let cur = null;
  const group = () => {
    cur = el('div', { class: 'sidebar-contact' });
    const contactTitle = (document.documentElement.lang || 'de').startsWith('de') ? 'KONTAKT' : 'CONTACT';
    if (!groups.length) cur.append(el('div', { class: 'sidebar-contact-title' }, contactTitle));
    groups.push(cur);
    return cur;
  };
  nodes.forEach((node) => {
    if (/^H[3-6]$/.test(node.tagName)) {
      group().append(node);
      return;
    }
    const target = cur || group();
    const a = node.querySelector('a');
    const href = a ? a.getAttribute('href') || '' : '';
    if (href.startsWith('mailto:')) {
      node.classList.add('sidebar-contact-mail');
      node.prepend(icon('mail'), ' ');
    } else if (a) {
      node.classList.add('sidebar-contact-mail', 'sidebar-contact-link');
      node.prepend(icon('arrow-right'), ' ');
    } else if (/^\+?[\d\s()-]{6,}$/.test(clean(node.textContent))) {
      node.classList.add('sidebar-contact-mail');
      node.prepend(icon('phone'), ' ');
    }
    target.append(node);
  });
  return groups;
}

async function buildSidebar(section) {
  const aside = el('aside', { class: 'pe05-sidebar' });
  const tools = [];
  let cur = null;
  contentOf(section).forEach((node) => {
    if (node.tagName === 'H2') {
      cur = { label: clean(node.textContent), picture: null, nodes: [] };
      tools.push(cur);
    } else if (cur) {
      const pic = node.querySelector('picture, img');
      if (pic && !cur.picture && clean(node.textContent) === '') cur.picture = pic;
      else cur.nodes.push(node);
    }
  });

  const override = getMetadata('sidebar-contact');
  let contactNodes = null;
  if (override) {
    const frag = await loadFragment(new URL(override, window.location).pathname);
    if (frag) contactNodes = contentOf(frag.querySelector('.section'));
  }

  const items = tools.map((tool) => {
    const tpic = tool.picture;
    const timg = tpic?.tagName === 'IMG' ? tpic : tpic?.querySelector('img');
    if (timg) timg.loading = 'eager';
    // the button's visible title names it; the icon's alt repeated it (axe image-redundant-alt)
    if (timg) timg.setAttribute('alt', '');
    const btn = el(
      'button',
      { type: 'button', class: 'sidebar-element-buttons', 'aria-expanded': 'false' },
      tool.picture,
      el('span', { class: 'sidebar-button-title' }, tool.label),
    );
    const panel = el('div', { class: 'sidebar-panel' });
    const list = tool.nodes.find((n) => /^(UL|OL)$/.test(n.tagName));
    let close = icon('close');
    if (list) {
      panel.classList.add('open-left');
      list.querySelectorAll(':scope > li').forEach((li) => {
        const a = li.querySelector('a');
        const pic = li.querySelector('picture, img');
        if (!a) return;
        const name = clean(a.textContent);
        a.className = 'sidebar-link';
        a.setAttribute('aria-label', name);
        a.setAttribute('title', name);
        a.replaceChildren(...(pic ? [pic] : [name]));
        panel.append(a);
      });
      tool.nodes.filter((n) => n !== list).forEach((n) => {
        const a = n.querySelector('a');
        if (!a) return;
        a.append(' ', icon('arrow-right'));
        n.classList.add('sidebar-all');
        panel.append(n);
      });
    } else {
      panel.classList.add('open-top');
      panel.append(...buildContact(contactNodes || tool.nodes));
      close = icon('arrow-right-down');
    }
    const closeAttrs = { type: 'button', class: 'sidebar-close', 'aria-label': 'Schließen' };
    panel.append(el('button', closeAttrs, close));
    return el('div', { class: 'sidebar-item' }, btn, panel);
  });

  items.forEach((it) => {
    const btn = it.querySelector('.sidebar-element-buttons');
    const set = (open) => {
      items.forEach((o) => {
        if (o !== it) {
          o.classList.remove('is-open');
          o.querySelector('.sidebar-element-buttons').setAttribute('aria-expanded', 'false');
        }
      });
      it.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    btn.addEventListener('click', () => set(!it.classList.contains('is-open')));
    it.querySelector('.sidebar-close').addEventListener('click', () => set(false));
  });
  aside.append(...items);
  return aside;
}

/**
 * loads and decorates the footer
 * @param {Element} block The footer block element
 */
export default async function decorate(block) {
  const footerPath = chromePath('footer', { meta: getMetadata('footer'), path: window.location.pathname });
  const fragment = await loadFragment(footerPath);
  if (!fragment) return;
  const sections = [...fragment.querySelectorAll(':scope > .section')];
  const [colsSec, brandsSec, legalSec, sidebarSec] = sections;

  const grid = el('div', { class: 'inner footer-grid' }, buildColumns(colsSec));
  const brandsOff = getMetadata('footer-brands').toLowerCase() === 'off';
  if (brandsSec && !brandsOff) grid.append(buildBrands(brandsSec));

  const root = el(
    'div',
    { class: 'dbg-footer' },
    el(
      'section',
      { class: 'dbg-footer-content-section' },
      el('div', { class: 'container padding' }, grid),
    ),
    buildLegal(legalSec),
  );
  if (sidebarSec) root.append(await buildSidebar(sidebarSec));
  block.replaceChildren(root);
}
