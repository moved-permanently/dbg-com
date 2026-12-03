/**
 * Breadcrumb strip (source pe06-breadcrumb) + the page's site functions (Teilen / Drucken).
 *
 * Authored: one cell holding a list of links, home first, current page (or section) last:
 *   <ul><li><a href="/dbg-de">Deutsche Börse Group</a></li> …
 *     <li><a href="…">Stammdaten</a></li></ul>
 * The list is MOVED (EW1); separators, the home glyph and the last-item colour are CSS only.
 * A narrow viewport collapses the trail from the front ("… > AKTIE & ANLEIHEN > STAMMDATEN"),
 * the source's fit algorithm: items fitted from the last one backwards, a "…" item shown when
 * anything was hidden. Re-runs on resize.
 *
 * Site functions (labels in the page language, scripts/labels.js): the source renders "Teilen"
 * (share popup: LinkedIn, X, Facebook, Google+)
 * and "Drucken" (print) beside the page h1 on every page that carries a breadcrumb. They are
 * derived from the page URL + h1 (no authored text), so this block owns them: it wraps the
 * first `main h1` in `.page-headline > .page-header` and appends `.site-functions`.
 * Page metadata `site-functions: off` suppresses them. The share popup follows the source's
 * popup state machine: one document click handler, any click outside closes it.
 */

import { pageLabel } from '../../scripts/labels.js';

const getMeta = (name) => {
  const meta = document.head.querySelector(`meta[name="${name}"]`);
  return meta ? meta.content.trim() : '';
};

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  });
  children.flat().forEach((c) => { if (c) e.append(c); });
  return e;
}

const icon = (name, extra = '') => el('i', {
  class: `icon icon-${name}${extra ? ` ${extra}` : ''}`,
  'aria-hidden': 'true',
});

function collectList(block) {
  const ul = block.querySelector('ul, ol');
  if (ul) return ul;
  // HARNESS-ONLY fallback (EW5): links authored as paragraphs — the anchors are moved into a
  // generated list; DA content authors the list itself.
  const list = el('ul');
  block.querySelectorAll('a').forEach((a) => list.append(el('li', {}, a)));
  return list;
}

/**
 * which items of a trail fit (widths: home first, each at its one-line width; room: the trail
 * width): items are fitted from the last one backwards; the first that does not fit goes with
 * all before it, and the one after it too when the "…" (dotsW) has no room. The last item, the
 * current page, always stays: when it does not fit (alone, or beside the "…") it wraps.
 * { hide: leading items hidden, dots: "…" shown, wrap: the last item wraps }. A trail that fills
 * its width exactly is not cut (order 163: VSTOXX Derivatives at 412 px)
 */
export function fitItems(widths, room, gap, dotsW) {
  const n = widths.length;
  let left = room;
  for (let i = n - 1; i >= 0; i -= 1) {
    const need = widths[i] + gap;
    if (left >= need) {
      left -= need;
    } else if (i === n - 1) {
      return { hide: i, dots: i > 0, wrap: true };
    } else if (left >= dotsW + gap) {
      return { hide: i + 1, dots: true, wrap: false };
    } else {
      // no room for the "…": the item after the cut goes too, unless it is the current page
      if (i + 1 === n - 1) return { hide: i + 1, dots: true, wrap: true };
      return { hide: i + 2, dots: true, wrap: false };
    }
  }
  return { hide: 0, dots: false, wrap: false };
}

function fitTrail(trail, list, dots) {
  const items = [...list.children];
  if (!items.length || !trail.clientWidth) return;
  // measured on one line: items never shrink or wrap (breadcrumb.css), the last one only after
  // the fit says so (order 165: a squeezed current page measured narrow, the fit kept it squeezed
  // and wrapped, and the unfitted first frame was three lines tall)
  trail.classList.remove('breadcrumb-wrap-last');
  items.forEach((it) => { it.hidden = false; });
  dots.hidden = false;
  const dotsW = dots.offsetWidth;
  dots.hidden = true;
  const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
  const widths = items.map((it) => it.offsetWidth);
  const { hide, dots: cut, wrap } = fitItems(widths, trail.clientWidth, gap, dotsW);
  items.forEach((it, i) => { it.hidden = i < hide; });
  dots.hidden = !cut;
  trail.classList.toggle('breadcrumb-wrap-last', wrap);
}

function shareUrl() {
  const canonical = document.querySelector('link[rel="canonical"]');
  return canonical ? canonical.href : `${window.location.origin}${window.location.pathname}`;
}

function buildSiteFunctions(title) {
  const url = shareUrl();
  const t = encodeURIComponent(title);
  const u = encodeURIComponent(url);
  // the source's share icons were never part of the code (their files 404ed): the networks by
  // name instead; the Google+ link is gone with the service (2019)
  const share = (name, href) => el('a', {
    class: 'share-link', href, target: '_blank', rel: 'noopener',
  }, name);
  const links = [
    share('LinkedIn', `https://www.linkedin.com/shareArticle?mini=true&url=${u}&title=${t}`),
    share('X', `https://twitter.com/home?status=${t}+${u}`),
    share('Facebook', `https://www.facebook.com/sharer.php?s=100&p[url]=${u}&p[title]=${t}`),
  ];
  const trigger = el(
    'button',
    { type: 'button', class: 'site-fn share-trigger', 'aria-expanded': 'false' },
    icon('share'),
    ` ${pageLabel('share')} `,
    icon('chevron-down', 'share-chevron'),
  );
  const overlay = el('div', { class: 'share-overlay', hidden: '' }, links);
  const print = el('button', { type: 'button', class: 'site-fn' }, icon('print'), ` ${pageLabel('print')}`);
  print.addEventListener('click', () => window.print());

  const close = () => {
    overlay.hidden = true;
    trigger.classList.remove('active');
    trigger.setAttribute('aria-expanded', 'false');
  };
  // source popup.js: one body handler; a click inside the overlay leaves it open, a click on the
  // trigger of a closed overlay re-opens it, every other click closes it
  document.addEventListener('click', (e) => {
    if (overlay.contains(e.target)) return;
    const reopen = trigger.contains(e.target) && overlay.hidden;
    close();
    if (!reopen) return;
    overlay.style.right = '';
    overlay.hidden = false;
    if (overlay.getBoundingClientRect().right > window.innerWidth) overlay.style.right = '0';
    trigger.classList.add('active');
    trigger.setAttribute('aria-expanded', 'true');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) {
      close();
      trigger.focus();
    }
  });

  return el(
    'div',
    { class: 'site-functions' },
    el('div', { class: 'share' }, trigger, overlay),
    print,
  );
}

function decoratePageHeader() {
  if (getMeta('site-functions').toLowerCase() === 'off') return;
  const h1 = document.querySelector('main h1');
  if (!h1 || h1.closest('.page-header')) return;
  const header = el('div', { class: 'page-header' });
  const headline = el('div', { class: 'page-headline' }, header);
  h1.before(headline);
  header.append(h1, buildSiteFunctions(h1.textContent));
  // the subheadline right after the headline (CSS page-subheadline; in the DA editor the
  // headline's next sibling is the h2's .prosemirror-editor box, see breadcrumb.css)
  const sub = headline.nextElementSibling;
  if (sub?.tagName === 'H2') sub.classList.add('page-subheadline');
}

export default function decorate(block) {
  const list = collectList(block);
  const dots = el(
    'span',
    { class: 'breadcrumb-dots', hidden: '', 'aria-hidden': 'true' },
    el('span', { class: 'breadcrumb-dots-label' }, '...'),
    el('span', { class: 'breadcrumb-separator' }),
  );
  const trail = el('nav', { class: 'breadcrumb-trail', 'aria-label': 'Breadcrumb' }, dots, list);
  block.replaceChildren(trail);

  const fit = () => fitTrail(trail, list, dots);
  // the section is display:none until it has loaded: fit whenever the trail gets its width
  // and again when the web fonts arrive (fonts.css loads after the first sections)
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(fit);
    ro.observe(trail);
    ro.observe(list);
  } else {
    window.addEventListener('resize', fit);
  }
  if (document.fonts) document.fonts.addEventListener('loadingdone', fit);

  decoratePageHeader();
}
