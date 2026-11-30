/**
 * Sub navigation strip (source pe13-sub-navi): grey band under the breadcrumb.
 *
 * Authored: one cell holding a nested list — the section's overview link, then its pages:
 *   <ul><li><a href="/dbg-de/…/aktie-und-anleihen">Aktie &amp; Anleihen</a>
 *     <ul><li><a href="/dbg-de/…/stammdaten">Stammdaten</a></li> …</ul></li></ul>
 * The list is MOVED (EW1). The link whose path is the current page is marked active
 * (`aria-current="page"`): a child on a sub-page, the overview link on the section page.
 * Desktop: the overview link stays put, the page links scroll horizontally beside it;
 * phone: the overview link scrolls with them as the first item — the source's hide-*-tablet
 * pair, reproduced with a presentational clone of the overview item (EW4: instrumentation
 * stripped; the authored link stays the first copy in DOM order).
 */

import { pageLabel } from '../../scripts/labels.js';

function stripInstrumentation(node) {
  [node, ...node.querySelectorAll('*')].forEach((n) => {
    [...n.attributes].forEach((a) => {
      if (a.name.startsWith('data-')) n.removeAttribute(a.name);
    });
  });
  return node;
}

// a trailing "/index" is a real page here (IMS → …/ims/index), not the folder's own page,
// so only the extension and a trailing slash are dropped
const norm = (path) => decodeURIComponent(path)
  .replace(/\.html$/, '')
  .replace(/\/$/, '')
  .toLowerCase();

function markActive(list) {
  const here = norm(window.location.pathname);
  list.querySelectorAll('a[href]').forEach((a) => {
    let path;
    try {
      path = norm(new URL(a.href, window.location.href).pathname);
    } catch {
      return;
    }
    if (path === here) {
      a.setAttribute('aria-current', 'page');
    }
  });
}

export default function decorate(block) {
  let list = block.querySelector('ul, ol');
  if (!list) {
    // HARNESS-ONLY fallback (EW5): links authored as paragraphs; anchors are moved into a list.
    list = document.createElement('ul');
    block.querySelectorAll('a').forEach((a) => {
      const li = document.createElement('li');
      li.append(a);
      list.append(li);
    });
  }
  const overview = list.querySelector(':scope > li');
  if (overview) {
    overview.classList.add('sub-navigation-main');
    const link = overview.querySelector(':scope > a, :scope > p > a');
    let pages = overview.querySelector(':scope > ul, :scope > ol');
    if (!pages) {
      pages = document.createElement('ul');
      overview.append(pages);
    }
    if (link && !pages.querySelector('.sub-navigation-clone')) {
      const clone = document.createElement('li');
      clone.className = 'sub-navigation-clone';
      clone.append(stripInstrumentation(link.cloneNode(true)));
      pages.prepend(clone);
    }
  }
  markActive(list);

  // source pe13: the strip opens scrolled so the item BEFORE the current page's link sits at
  // its left edge (clamped by the browser at the strip's end): at 360 the active link shows
  // with its predecessor (IR kennzahlen / abschlusspruefer / praesentationen, media
  // strategie), at 1440 an overflowing strip opens at its end (IR kontakt / praesentationen).
  // The predecessor of the first page is the phone clone; hidden on desktop, it means 0.
  // Re-applied on resize (the section is hidden at decorate time).
  const strip = overview && overview.querySelector(':scope > ul, :scope > ol');
  const current = strip && [...strip.querySelectorAll(':scope > li:not(.sub-navigation-clone) a')]
    .find((a) => a.getAttribute('aria-current') === 'page');
  if (current && window.ResizeObserver) {
    const reveal = () => {
      if (!strip.clientWidth) return;
      const prev = current.closest('li').previousElementSibling;
      const box = prev && prev.getBoundingClientRect();
      const left = box && box.width
        ? box.left - strip.getBoundingClientRect().left + strip.scrollLeft
        : 0;
      strip.scrollTo({ left, behavior: 'instant' });
    };
    new ResizeObserver(reveal).observe(strip);
  }

  const nav = document.createElement('nav');
  nav.className = 'sub-navigation-inner';
  nav.setAttribute('aria-label', pageLabel('subnav'));
  nav.append(list);
  block.replaceChildren(nav);
}
