/**
 * Demo badge: once the showcase notice (scripts/showcase-notice.js) is acknowledged, a small label
 * fixed in the bottom right corner of every page: "DEMO | Not a <brand> website" ("Keine Website
 * von <brand>" on German pages). Ported from moved-permanently/lh-com scripts/demo-badge.js.
 *
 * - Position fixed, no pointer events, the page's body font; it moves up above whatever is fixed
 *   or sticky at its corner (looked at on resize, scroll and once a second) and hides under an
 *   overlay that covers most of the screen.
 * - The label is aria-hidden; the same words are a visually hidden paragraph before <main>.
 */
import { ofBrand } from './brand.js';

export const BADGE_TAG = 'DEMO';
const EDGE = 12;
const GAP = 8;
const OVERLAY = 0.4;

/** The badge's words for a brand in the page's language. */
export function badgeText(brand, htmlLang) {
  if (String(htmlLang || '').slice(0, 2).toLowerCase() === 'de') return `Keine Website ${ofBrand(brand)}`;
  return `Not ${/^[aeiou]/i.test(brand) && !/^eu/i.test(brand) ? 'an' : 'a'} ${brand} website`;
}

/**
 * Where the badge goes: lifted above the highest obstacle at its corner, hidden under one that
 * reaches over most of the viewport.
 */
export function placement(rect, viewportHeight, obstacles) {
  if (!obstacles.length) return { lift: 0, hidden: false };
  const top = Math.min(...obstacles.map((o) => o.top));
  if (top < viewportHeight * OVERLAY) return { lift: 0, hidden: true };
  return { lift: Math.max(0, Math.round(viewportHeight - top + GAP - EDGE)), hidden: false };
}

const CONTENT = 'a[href], button, input, select, textarea, iframe, img, svg, video, [tabindex], [role="button"]';
const isEmptyLayer = (el) => !el.textContent.trim() && !el.querySelector(CONTENT);

function obstaclesAt(rect, self) {
  const points = [
    [rect.left + 2, rect.top + 2], [rect.right - 2, rect.top + 2], [rect.left + 2, rect.bottom - 2],
    [rect.right - 2, rect.bottom - 2], [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2],
  ];
  const found = new Set();
  points.forEach(([x, y]) => {
    document.elementsFromPoint(x, y).forEach((hit) => {
      if (self.contains(hit)) return;
      const top = [document.body, document.documentElement];
      for (let el = hit; el && !top.includes(el); el = el.parentElement) {
        const { position } = window.getComputedStyle(el);
        if (position === 'fixed' || position === 'sticky') {
          if (!isEmptyLayer(el)) found.add(el);
          return;
        }
      }
    });
  });
  return [...found].map((el) => ({ top: el.getBoundingClientRect().top }));
}

function watch(badge) {
  let frame = 0;
  let current = { lift: -1, hidden: false };
  const place = () => {
    frame = 0;
    const r = badge.getBoundingClientRect();
    if (!r.width) return;
    const bottom = window.innerHeight - EDGE;
    const right = document.documentElement.clientWidth - EDGE;
    const rest = {
      top: bottom - r.height, bottom, left: right - r.width, right,
    };
    let next = { lift: 0, hidden: false };
    for (let i = 0; i < 3; i += 1) {
      const at = { ...rest, top: rest.top - next.lift, bottom: rest.bottom - next.lift };
      const found = placement(at, window.innerHeight, obstaclesAt(at, badge));
      if (found.hidden) {
        next = found;
        break;
      }
      if (found.lift <= next.lift) break;
      next = found;
    }
    if (next.lift === current.lift && next.hidden === current.hidden) return;
    current = next;
    badge.hidden = next.hidden;
    badge.style.setProperty('--demo-badge-lift', `${next.lift}px`);
  };
  const soon = () => {
    if (!frame) frame = window.requestAnimationFrame(place);
  };
  window.addEventListener('resize', soon, { passive: true });
  window.addEventListener('scroll', soon, { passive: true });
  window.setInterval(() => {
    if (document.visibilityState !== 'hidden') soon();
  }, 1000);
  place();
}

function shrinkFrom(badge, from) {
  if (!from || !badge.animate) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = badge.getBoundingClientRect();
  if (!to.width || !to.height) return;
  const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
  const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
  const scale = Math.min(4, Math.max(1, from.width / to.width));
  badge.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.2 },
    { transform: 'none', opacity: 1 },
  ], { duration: 450, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
}

let shown = false;

/**
 * Shows the badge once per page view.
 * @param {{brand: string, from?: DOMRect}} options the brand's name; the notice's dialog
 *   to shrink from
 */
export default async function showDemoBadge({ brand, from = null }) {
  if (shown) return;
  shown = true;
  const { loadCSS } = await import('./aem.js');
  await loadCSS(`${window.hlx.codeBasePath}/styles/demo-badge.css`);
  const lang = document.documentElement.lang || 'de';
  const words = badgeText(brand, lang);
  const badge = document.createElement('div');
  badge.className = 'demo-badge';
  badge.setAttribute('aria-hidden', 'true');
  const tag = document.createElement('span');
  tag.className = 'demo-badge-tag';
  tag.textContent = BADGE_TAG;
  const text = document.createElement('span');
  text.className = 'demo-badge-text';
  text.textContent = words;
  badge.append(tag, text);
  const sr = document.createElement('p');
  sr.className = 'demo-badge-sr';
  sr.textContent = `Demo: ${words}.`;
  const main = document.querySelector('main');
  if (main) main.before(sr);
  else document.body.prepend(sr);
  document.body.append(badge);
  watch(badge);
  shrinkFrom(badge, from);
}
