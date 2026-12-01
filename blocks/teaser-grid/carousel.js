/**
 * teaser-grid variant `carousel` (order 97): a media library album as on www, a strip of cards
 * that shows three from 769 px and one below, with previous / next buttons and one dot per page.
 * The cards stay in the block (the strip scrolls); the controls follow it. Without more cards than
 * fit, there are no controls. Pure part tested in test/teaser-grid-carousel.test.mjs.
 */
import { pageLabel } from '../../scripts/labels.js';

/** cards in view at a viewport width */
export const perView = (width) => (width >= 769 ? 3 : 1);

/** the number of pages for a number of cards */
export const pageCount = (count, view) => Math.max(1, Math.ceil(count / Math.max(1, view)));

/** the page a scroll position shows (a page is the strip's width); the last page at the end */
export function pageAt(scrollLeft, pageWidth, scrollWidth, pages) {
  if (!pageWidth || pages <= 1) return 0;
  if (scrollLeft + pageWidth >= scrollWidth - 2) return pages - 1;
  return Math.min(pages - 1, Math.max(0, Math.round(scrollLeft / pageWidth)));
}

const button = (cls, label, html) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.setAttribute('aria-label', label);
  if (html) b.innerHTML = html;
  return b;
};

/** turn a decorated teaser-grid (cards as children) into the carousel */
export function carousel(block) {
  const cards = [...block.children];
  const controls = document.createElement('div');
  controls.className = 'teaser-grid-carousel-controls';
  const prev = button('teaser-grid-carousel-prev', pageLabel('previous'), '<i class="icon icon-chevron-left" aria-hidden="true"></i>');
  const next = button('teaser-grid-carousel-next', pageLabel('next'), '<i class="icon icon-chevron-right" aria-hidden="true"></i>');
  const dots = document.createElement('div');
  dots.className = 'teaser-grid-carousel-dots';
  controls.append(prev, dots, next);
  block.setAttribute('role', 'region');
  block.setAttribute('aria-roledescription', 'carousel');
  block.tabIndex = 0;
  const heading = block.closest('.section')?.previousElementSibling?.querySelector('h2');
  if (heading?.textContent) block.setAttribute('aria-label', heading.textContent.trim());

  let pages = 1;
  // a page is the strip's width plus one gap (the gap after its last card)
  const step = () => block.clientWidth + (parseFloat(getComputedStyle(block).columnGap) || 0);
  const go = (page) => block.scrollTo({ left: page * step(), behavior: 'smooth' });
  const current = () => pageAt(block.scrollLeft, step(), block.scrollWidth, pages);
  const update = () => {
    const at = current();
    [...dots.children].forEach((d, i) => d.setAttribute('aria-current', i === at ? 'true' : 'false'));
    prev.disabled = at === 0;
    next.disabled = at === pages - 1;
  };
  const layout = () => {
    const n = pageCount(cards.length, perView(window.innerWidth));
    controls.hidden = n <= 1;
    // the dots change only with the page count (a focused dot keeps its focus on resize)
    if (n !== pages || !dots.children.length) {
      pages = n;
      dots.replaceChildren(...Array.from({ length: pages }, (_, i) => {
        const d = button('teaser-grid-carousel-dot', `${pageLabel('slide')} ${i + 1} / ${pages}`);
        d.addEventListener('click', () => go(i));
        return d;
      }));
    }
    update();
  };
  prev.addEventListener('click', () => go(Math.max(0, current() - 1)));
  next.addEventListener('click', () => go(Math.min(pages - 1, current() + 1)));
  block.addEventListener('scroll', () => window.requestAnimationFrame(update), { passive: true });
  // the block's CSS may apply after decoration, and the width changes: measure again on resize
  new ResizeObserver(layout).observe(block);
  block.after(controls);
  layout();
}

export default carousel;
