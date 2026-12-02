import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';
import { chromePath } from '../../scripts/lang.js';
import { languageTargets, activeIndex, needsLanguageMap } from './lang-switch.js';
import { pageLabel } from '../../scripts/labels.js';
import { addLinkContext } from '../../scripts/link-context.js';
import { menuExit, outsideOf, openerOf } from './menu-keys.js';

/*
 * Deutsche Börse Group header — template-slotted from the gated prototype chrome
 * (stardust/prototypes/canon.css + *-proposed.html #header). Reads the /nav document:
 *   section 1  brand: the logo link
 *   section 2  meta links list, then the language list
 *   section 3  tools list: Suchen (nested list of search links: href = form action with the
 *              input name as query key, link text = placeholder, `#_blank` = new window),
 *              Konto (nested account links), Eye-Able, Menü
 *   section 4  primary navigation: nested lists, top item > column > link
 *   section 5  flyout teasers: per teaser an h2 naming its top item, then picture, h3, p, link
 * Behaviour (header contract / prototype script): ticking UTC clock, sticky morph past
 * scrollY 5, click/Enter mega-menu flyouts (one open), burger drawer with drill-down panels,
 * search panel and account popover toggles, Escape closes and returns focus.
 */

const MOBILE = window.matchMedia('(width < 769px)');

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

/** the direct link of a list item (the pipeline may wrap it in a <p>) */
function itemLink(li) {
  return li.querySelector(':scope > a, :scope > p > a, :scope > strong > a');
}

/** the label text of a list item that carries a nested list */
function itemLabel(li) {
  const a = itemLink(li);
  if (a) return clean(a.textContent);
  const isList = (n) => n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName);
  const parts = [...li.childNodes].filter((n) => !isList(n));
  return clean(parts.map((n) => n.textContent).join(' '));
}

const subList = (li) => li.querySelector(':scope > ul, :scope > ol');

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

/* ---------- top bar ---------- */
function buildClock() {
  const time = el('time', { class: 'current-datetime' });
  const tick = () => {
    const d = new Date();
    time.textContent = `${d.toISOString().substring(11, 19)} UTC`;
    time.setAttribute('datetime', d.toISOString());
  };
  tick();
  setInterval(tick, 1000);
  return time;
}

function buildSearch(li) {
  const label = itemLabel(li) || pageLabel('search');
  const btn = el(
    'button',
    { type: 'button', 'aria-expanded': 'false', 'aria-label': label },
    el('span', {}, label),
    ' ',
    icon('search'),
  );
  const pane = el('ul', { class: 'nav-search', hidden: '' });
  [...(subList(li)?.querySelectorAll(':scope > li') || [])].forEach((item, i) => {
    const a = item.querySelector('a');
    if (!a) return;
    const url = new URL(a.getAttribute('href'), window.location);
    const name = [...url.searchParams.keys()][0] || 'query';
    const blank = url.hash === '#_blank';
    url.search = '';
    url.hash = '';
    const input = el('input', {
      type: 'text',
      name,
      id: i ? 'search-price-input' : 'search-text-input',
      placeholder: clean(a.textContent),
      'aria-label': clean(a.textContent),
    });
    const form = el(
      'form',
      {
        class: 'button-form',
        method: 'get',
        action: url.href,
        role: 'search',
        // two search landmarks need their own names: the website, then the securities
        'aria-label': pageLabel(i ? 'searchSecurities' : 'searchSite'),
        target: blank ? '_blank' : null,
      },
      el('label', {}, input),
      el('button', { type: 'submit', 'aria-label': label }, icon('search')),
    );
    pane.append(el('li', { class: i ? 'search-price' : 'search-text' }, form));
  });
  return el('div', { class: 'search' }, btn, pane);
}

/* icon-only buttons get a name in the page language (the source's had none: WCAG 4.1.2) */

function buildAccount(li) {
  const btn = el('button', { type: 'button', 'aria-expanded': 'false', 'aria-label': pageLabel('account') }, icon('person-circle'));
  const list = subList(li) || el('ul');
  const pane = el('ul', { class: 'popover', hidden: '' });
  [...list.querySelectorAll(':scope > li')].forEach((item) => {
    const a = item.querySelector('a');
    if (a) pane.append(el('li', {}, a));
  });
  return el('div', { class: 'account' }, btn, pane);
}

function buildEyeAble() {
  const btn = el('button', { type: 'button', 'aria-label': pageLabel('accessibility') }, icon('eye-able'));
  btn.addEventListener('click', () => {
    if (window.EyeAbleAPI && window.EyeAbleAPI.toggleToolbar) window.EyeAbleAPI.toggleToolbar();
  });
  return el('div', { class: 'eyeable' }, btn);
}

function buildBurger() {
  return el(
    'div',
    { class: 'burger' },
    el('button', {
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'burger-drawer',
      'aria-label': pageLabel('menu'),
    }, icon('burger-menue')),
  );
}

/* ---------- navigation model ---------- */
function readNav(section) {
  const top = section?.querySelector('ul');
  if (!top) return [];
  return [...top.querySelectorAll(':scope > li')].map((li) => {
    const a = itemLink(li);
    const cols = [...(subList(li)?.querySelectorAll(':scope > li') || [])].map((cli) => ({
      a: itemLink(cli),
      label: itemLabel(cli),
      links: [...(subList(cli)?.querySelectorAll(':scope > li') || [])]
        .map((sli) => itemLink(sli)).filter(Boolean),
    }));
    return {
      a, label: itemLabel(li), href: a ? a.getAttribute('href') : '#', cols,
    };
  });
}

function readTeasers(section) {
  const teasers = {};
  if (!section) return teasers;
  let cur = null;
  [...section.querySelectorAll('.default-content-wrapper > *')].forEach((node) => {
    if (node.tagName === 'H2') {
      cur = { picture: null, nodes: [] };
      teasers[clean(node.textContent)] = cur;
    } else if (cur) {
      const pic = node.querySelector('picture, img');
      if (pic && !cur.picture) cur.picture = pic;
      else cur.nodes.push(node);
    }
  });
  return teasers;
}

function buildTeaser(t) {
  const box = el('div', { class: 'fo-teaser' });
  if (t.picture) box.append(t.picture);
  t.nodes.forEach((n) => {
    const a = n.querySelector('a');
    if (a && n.tagName === 'P' && clean(n.textContent) === clean(a.textContent)) {
      a.className = 'btn';
      a.append(icon(isExternal(a.getAttribute('href')) ? 'external-link' : 'arrow-right'));
      // a "READ MORE" button names no target: the teaser's heading as hidden context
      addLinkContext(a, t.nodes.find((x) => /^H[1-6]$/.test(x.tagName))?.textContent);
      box.append(el('div', { class: 'btn-row' }, a));
    } else {
      box.append(n);
    }
  });
  return box;
}

function buildPrimary(items) {
  const ul = el('ul', { class: 'nav-primary inner' });
  items.forEach((item, i) => {
    if (i) ul.append(el('li', { class: 'spacer', 'aria-hidden': 'true' }));
    const a = el('a', { href: item.href }, item.label);
    if (item.cols.length) a.append(' ', icon('chevron-down'));
    item.topLink = a;
    ul.append(el('li', {}, a));
  });
  return el('nav', { class: 'main-navigation container', 'aria-label': pageLabel('mainNav') }, ul);
}

function buildFlyouts(items, teasers) {
  const wrap = el('div', { class: 'flyouts' });
  items.forEach((item, i) => {
    if (!item.cols.length) return;
    const menu = el('div', { class: 'fo-menu' });
    item.cols.forEach((col) => {
      const subHref = col.a ? col.a.getAttribute('href') : '#';
      const sub = el('a', { class: 'fo-sub', href: subHref }, col.label);
      const subsub = el('div', { class: 'fo-subsub' });
      col.links.forEach((l) => {
        const attrs = { class: 'fo-subsub-link', href: l.getAttribute('href') };
        subsub.append(el('a', attrs, clean(l.textContent)));
      });
      menu.append(el('div', { class: 'fo-col' }, sub, subsub));
    });
    const teaser = teasers[item.label];
    if (teaser) menu.append(buildTeaser(teaser));
    const closeAttrs = { type: 'button', class: 'fo-close', 'aria-label': pageLabel('close') };
    const close = el('button', closeAttrs, icon('chevron-up'));
    const flyout = el(
      'div',
      { class: 'flyout', id: `flyout-${i}`, hidden: '' },
      el(
        'div',
        { class: 'inner' },
        el(
          'div',
          { class: 'fo-head' },
          el('a', { class: 'fo-overview', href: item.href }, icon('arrow-right'), ` ${pageLabel('overview')}`),
        ),
        menu,
      ),
      close,
    );
    item.flyout = flyout;
    wrap.append(flyout);
  });
  return wrap;
}

function bnItem(label, href) {
  const lab = el('div', { class: 'bn-label' }, el('p', {}, label));
  if (href) return el('a', { class: 'bn-item', href }, lab);
  lab.append(el('span', {}, icon('chevron-right')));
  return el('button', { type: 'button', class: 'bn-item' }, lab);
}

function buildBurgerPanels(items) {
  const panels = el('div', { class: 'burger-panels' });
  const root = el('div', { class: 'bn-panel is-root' });
  panels.append(root);
  const addPanel = (parent, label, href, overview, entries) => {
    const back = el('button', { type: 'button', 'aria-label': pageLabel('back') }, icon('chevron-left'));
    const panel = el(
      'div',
      { class: 'bn-panel', hidden: '' },
      el('div', { class: 'bn-back' }, back, el('a', { href }, label)),
    );
    if (overview) {
      panel.append(el(
        'a',
        { class: 'bn-overview', href },
        el('span', { class: 'bn-overview-icon' }, icon('arrow-right')),
        el('p', {}, pageLabel('overview')),
      ));
    }
    entries.forEach((e) => panel.append(e));
    panel.parentPanel = parent;
    panels.append(panel);
    return panel;
  };
  items.forEach((item) => {
    if (!item.cols.length) {
      root.append(bnItem(item.label, item.href));
      return;
    }
    const entries = [];
    const panel = addPanel(root, item.label, item.href, true, entries);
    item.cols.forEach((col) => {
      const href = col.a ? col.a.getAttribute('href') : '#';
      if (!col.links.length) {
        panel.append(bnItem(col.label, href));
        return;
      }
      const b = bnItem(col.label);
      panel.append(b);
      const links = col.links.map((l) => bnItem(clean(l.textContent), l.getAttribute('href')));
      b.bnTarget = addPanel(panel, col.label, href, false, links);
    });
    const b = bnItem(item.label);
    b.bnTarget = panel;
    root.append(b);
  });
  return panels;
}

/* ---------- behaviour ---------- */
function wire(root, items) {
  const header = root;
  const panels = [...header.querySelectorAll('.bn-panel')];
  const show = (p) => panels.forEach((x) => { x.hidden = x !== p; });
  const lock = (on) => {
    document.documentElement.style.overflow = on && MOBILE.matches ? 'hidden' : '';
  };

  // sticky morph past scrollY 5: the <header> host turns fixed and the body is padded by the
  // resting header height, as the source (dbg-refresh chunk 11)
  const host = header.closest('header') || header;
  let restH = host.offsetHeight;
  const onScroll = () => {
    const s = window.scrollY > 5;
    if (s && !host.classList.contains('sticky')) restH = host.offsetHeight;
    host.classList.toggle('sticky', s);
    header.classList.toggle('sticky', s);
    document.body.style.paddingTop = s ? `${restH}px` : '';
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // desktop mega menu: click / Enter on a top item with a flyout, one open at a time
  const tops = items.filter((it) => it.flyout);
  const closeFlyouts = () => tops.forEach((it) => {
    it.flyout.hidden = true;
    it.topLink.setAttribute('aria-expanded', 'false');
  });
  tops.forEach((it) => {
    it.topLink.setAttribute('aria-expanded', 'false');
    it.topLink.setAttribute('aria-controls', it.flyout.id);
    it.topLink.addEventListener('click', (e) => {
      e.preventDefault();
      const open = it.flyout.hidden;
      closeFlyouts();
      it.flyout.hidden = !open;
      it.topLink.setAttribute('aria-expanded', open ? 'true' : 'false');
      // opened by keyboard (Enter or Space: no pointer, detail 0): focus into the panel, which
      // sits after all top items in the markup (order 72)
      if (open && e.detail === 0) it.flyout.querySelector('a[href]')?.focus();
    });
    // the trigger is a link: Space opens it like Enter, as for a button
    it.topLink.addEventListener('keydown', (e) => {
      if (e.key !== ' ') return;
      e.preventDefault();
      it.topLink.click();
    });
    // Tab past the panel's last link continues at the next top item, Shift+Tab before its first
    // goes back to its trigger; the panel closes
    it.flyout.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const stops = [...it.flyout.querySelectorAll('a[href], button')].filter((x) => x.offsetParent);
      const at = document.activeElement;
      const exit = menuExit({
        shift: e.shiftKey, first: at === stops[0], last: at === stops.at(-1),
      });
      if (!exit) return;
      e.preventDefault();
      it.flyout.hidden = true;
      it.topLink.setAttribute('aria-expanded', 'false');
      const after = tops[tops.indexOf(it) + 1]?.topLink;
      (exit === 'trigger' || !after ? it.topLink : after).focus();
    });
    it.flyout.querySelector('.fo-close').addEventListener('click', () => {
      it.flyout.hidden = true;
      it.topLink.setAttribute('aria-expanded', 'false');
      it.topLink.focus();
    });
  });

  // burger drill-down
  // by keyboard (Enter or Space: detail 0) focus follows the level: into the new panel's title,
  // and back to the item that opened it; the hidden panel held the focused button (order 76)
  const drillItems = [...header.querySelectorAll('button.bn-item')];
  drillItems.forEach((b) => {
    b.addEventListener('click', (e) => {
      if (!b.bnTarget) return;
      show(b.bnTarget);
      if (e.detail === 0) (b.bnTarget.querySelector('.bn-back a') || b.bnTarget.querySelector('a[href], button'))?.focus();
    });
  });
  header.querySelectorAll('.bn-back button').forEach((b) => {
    b.addEventListener('click', (e) => {
      const p = b.closest('.bn-panel');
      show(p.parentPanel || panels[0]);
      if (e.detail === 0) openerOf(drillItems, p)?.focus();
    });
  });

  // search panel + account popover
  [['.search', '.nav-search'], ['.account', '.popover']].forEach(([boxSel, paneSel]) => {
    const box = header.querySelector(boxSel);
    if (!box) return;
    const btn = box.querySelector('button');
    const pane = box.querySelector(paneSel);
    btn.addEventListener('click', () => {
      pane.hidden = !pane.hidden;
      btn.setAttribute('aria-expanded', pane.hidden ? 'false' : 'true');
      btn.classList.toggle('active', !pane.hidden);
      if (boxSel === '.search') {
        lock(!pane.hidden);
      }
    });
  });

  // burger drawer
  const burger = header.querySelector('.burger button');
  const drawer = header.querySelector('.burger-drawer');
  // opened by keyboard, the page behind the menu is inert until it closes, so Tab stays in the
  // header and its menu; a menu opened by touch or mouse leaves the page as it was (order 76)
  let inerted = [];
  const release = () => {
    inerted.forEach((n) => n.removeAttribute('inert'));
    inerted = [];
  };
  burger.addEventListener('click', (e) => {
    const open = header.classList.toggle('is-open');
    release();
    if (open && e.detail === 0) {
      inerted = outsideOf(document.body.children, host).filter((n) => !n.hasAttribute('inert'));
      inerted.forEach((n) => n.setAttribute('inert', ''));
    }
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    drawer.style.height = `${drawer.scrollHeight}px`;
    if (!open) {
      drawer.getBoundingClientRect();
      drawer.style.height = '0';
      show(panels[0]);
    }
    lock(open);
  });
  drawer.addEventListener('transitionend', () => {
    if (header.classList.contains('is-open')) drawer.style.height = 'auto';
  });

  // Escape closes the open layer and returns focus to its trigger
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (header.classList.contains('is-open')) {
      burger.click();
      burger.focus();
      return;
    }
    header.querySelectorAll('.nav-search, .popover').forEach((p) => {
      if (!p.hidden) {
        const b = p.parentElement.querySelector('button');
        b.click();
        b.focus();
      }
    });
    tops.forEach((it) => {
      if (!it.flyout.hidden) {
        it.flyout.hidden = true;
        it.topLink.setAttribute('aria-expanded', 'false');
        it.topLink.focus();
      }
    });
  });
}

/**
 * loads and decorates the header
 * @param {Element} block The header block element
 */
/**
 * DE/EN links to the page's counterpart (DA sheet /language-map of the site), else the other
 * homepage; the group and, since order 137, Eurex (/ex-de, /ex-en)
 */
async function setLanguageLinks(items) {
  // the status pages keep their authored links: no request for a map they do not use
  if (!needsLanguageMap(window.location.pathname)) return;
  let rows = [];
  try {
    const resp = await fetch('/language-map.json');
    if (resp.ok) rows = (await resp.json()).data || [];
  } catch (e) { /* no map: homepages */ }
  // Eurex until its first German pages and their pairs are out: the authored links stay (the DE
  // link to www.eurex.com/ex-de, not to an /ex-de that is not there yet)
  if (/^\/ex-/i.test(window.location.pathname) && !rows.length) return;
  const targets = languageTargets(rows, window.location.pathname);
  if (!targets) return;
  items.forEach((li) => {
    const a = li.querySelector('a');
    const key = clean(li.textContent).toLowerCase();
    if (a && targets[key]) a.href = targets[key];
  });
}

export default async function decorate(block) {
  const navPath = chromePath('nav', { meta: getMetadata('nav'), path: window.location.pathname });
  const fragment = await loadFragment(navPath);
  if (!fragment) return;
  const sections = [...fragment.querySelectorAll(':scope > .section')];
  const [brandSec, metaSec, toolsSec, navSec, teaserSec] = sections;

  // branding: the authored logo link, logo drawn from /icons (88 KB SVG, code asset)
  const brandLink = brandSec?.querySelector('a') || el('a', { href: '/' }, 'Deutsche Börse Group');
  const brandText = clean(brandLink.textContent) || 'Deutsche Börse Group';
  const logo = el('img', {
    class: 'logo',
    src: `${window.hlx.codeBasePath}/icons/dbg-logo.svg`,
    alt: brandText,
    width: '315',
    height: '58',
  });
  brandLink.replaceChildren(logo);
  brandLink.removeAttribute('title');
  const branding = el('div', { class: 'branding' }, brandLink);

  // top bar: clock, meta links, language switch
  const lists = [...(metaSec?.querySelectorAll('ul') || [])];
  const meta = lists[0] || el('ul');
  const lang = lists[1] || el('ul');
  lang.classList.add('lang');
  const langItems = [...lang.querySelectorAll(':scope > li')];
  const labels = langItems.map((li) => clean(li.textContent));
  const current = activeIndex(labels, document.documentElement.lang);
  langItems.forEach((li, i) => {
    if (i) li.before(el('li', { class: 'sep' }, '/'));
    const a = li.querySelector('a');
    if (a && i === current) a.classList.add('active');
  });
  setLanguageLinks(langItems);
  const top = el(
    'div',
    { class: 'header-top' },
    buildClock(),
    el('nav', { class: 'meta', 'aria-label': pageLabel('metaNav') }, meta),
    lang,
  );

  // tools: search, account, eye-able, burger
  const toolItems = [...(toolsSec?.querySelector('ul')?.querySelectorAll(':scope > li') || [])];
  const icons = el('div', { class: 'header-icons' });
  if (toolItems[0]) icons.append(buildSearch(toolItems[0]));
  if (toolItems[1]) icons.append(buildAccount(toolItems[1]));
  if (toolItems[2]) icons.append(buildEyeAble());
  icons.append(buildBurger());

  const items = readNav(navSec);
  const teasers = readTeasers(teaserSec);
  const primary = buildPrimary(items);
  const flyouts = buildFlyouts(items, teasers);
  const drawer = el(
    'nav',
    { class: 'burger-drawer', id: 'burger-drawer', 'aria-label': pageLabel('mobileNav') },
    buildBurgerPanels(items),
  );

  // current section: the top item whose path prefixes the page path
  const here = window.location.pathname.replace(/\/$/, '');
  items.forEach((it) => {
    const p = new URL(it.href, window.location).pathname.replace(/\/$/, '');
    const localeRoot = here.split('/').slice(0, 2).join('/');
    if (p && p !== localeRoot && (here === p || here.startsWith(`${p}/`))) {
      it.topLink.classList.add('active');
    }
  });

  const root = el(
    'div',
    { class: 'dbg-header' },
    el(
      'div',
      { class: 'header-content container' },
      el(
        'div',
        { class: 'inner header-grid' },
        branding,
        el('div', { class: 'header-right' }, top, icons),
      ),
    ),
    primary,
    flyouts,
    drawer,
  );
  block.replaceChildren(root);
  wire(root, items);
}
