import { deferFrame } from '../../scripts/deferred-frame.js';
import { frameTitle } from '../../scripts/a11y-labels.js';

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
    item.append(iframe);
    deferFrame(iframe, link.href);
    items.push(item);
  });
  block.replaceChildren(...items);
  block.style.setProperty('--embed-cols', String(Math.min(Math.max(items.length, 1), 3)));
}
