import { deferFrame } from '../../scripts/deferred-frame.js';
import { frameTitle } from '../../scripts/a11y-labels.js';
import { consentProvider, consentText } from './consent.js';

/**
 * embed — third-party iframes with a title (source EQS market-data teasers, walls.io wall).
 *
 * Authoring rows — one per embed:
 *   cell 1: the embed title (a heading, h3 on the source)
 *   cell 2: a link to the embed URL (its text, when it is not the URL, becomes the
 *           iframe's accessible title; otherwise the heading text does)
 *   cell 3 (optional): the frame height in px (default 300)
 * Frames load after the page's LCP and only near the viewport (scripts/deferred-frame.js);
 * until then the empty frame holds its final size.
 * Variants: default = market-data grid (up to three columns from 769 px);
 *   `social` = one full-width wall with the larger section title.
 * Frames of providers that set cookies (consent.js: walls.io, Google) wait for a click: a
 * placeholder of the frame's height says what loads from whom, with a button (loads the frame in
 * its place, focus moves to it) and a link to the same content on the provider's site.
 *
 * @ew-exempt embed link — read as the iframe source, never displayed
 * @ew-exempt metadata — the height cell is never displayed
 */

const text = (el) => (el ? el.textContent.trim() : '');

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

function isUrlText(a) {
  return /^https?:\/\//i.test(text(a));
}

let consentIds = 0;

/** the click-to-load placeholder of a frame (same height); the frame replaces it on click */
function consentPlaceholder(iframe, href, provider, height) {
  const t = consentText(provider, document.documentElement.lang);
  consentIds += 1;
  const box = wrapNode(null, 'embed-consent');
  box.style.height = `${height}px`;
  const note = document.createElement('p');
  note.className = 'embed-consent-note';
  note.id = `embed-consent-${consentIds}`;
  note.textContent = t.note;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.textContent = t.button;
  button.setAttribute('aria-describedby', note.id);
  const link = document.createElement('a');
  link.className = 'embed-consent-link';
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = t.link;
  button.addEventListener('click', () => {
    // focus waits on the item (the button is gone) and moves to the frame once it shows
    // (deferred-frame.js keeps it hidden while it loads), unless the visitor moved on
    const item = box.parentElement;
    item.tabIndex = -1;
    box.replaceWith(iframe);
    item.focus({ preventScroll: true });
    const shown = () => !iframe.classList.contains('frame-pending') && !iframe.classList.contains('frame-loading');
    const mo = new MutationObserver(() => {
      if (!shown()) return;
      mo.disconnect();
      if (document.activeElement === item) iframe.focus({ preventScroll: true });
    });
    mo.observe(iframe, { attributes: true, attributeFilter: ['class'] });
    deferFrame(iframe, href);
  });
  box.append(note, button, link);
  return box;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .embed-item')) return;
  const items = [];
  [...block.children].forEach((row) => {
    const cells = [...row.children];
    const heading = row.querySelector('h1, h2, h3, h4, h5, h6');
    const link = [...row.querySelectorAll('a[href]')]
      .find((a) => !a.closest('h1, h2, h3, h4, h5, h6'));
    const sizeCell = cells.find((c) => /^\d{2,4}(px)?$/i.test(text(c)));
    if (!link) return;
    const item = wrapNode(null, 'embed-item');
    if (heading) item.append(wrapNode(heading, 'embed-title'));
    const iframe = document.createElement('iframe');
    iframe.loading = 'lazy';
    iframe.title = frameTitle({
      heading: heading ? text(heading) : '',
      linkText: isUrlText(link) ? '' : text(link),
      href: link.href,
    }, document.documentElement.lang);
    if (!isUrlText(link)) iframe.setAttribute('aria-label', text(link));
    iframe.setAttribute('allowfullscreen', '');
    const height = sizeCell ? parseInt(text(sizeCell), 10) : 300;
    iframe.style.height = `${height}px`;
    const provider = consentProvider(link.href);
    if (provider) item.append(consentPlaceholder(iframe, link.href, provider, height));
    else {
      item.append(iframe);
      deferFrame(iframe, link.href);
    }
    items.push(item);
  });
  block.replaceChildren(...items);
  block.style.setProperty('--embed-cols', String(Math.min(Math.max(items.length, 1), 3)));
}
