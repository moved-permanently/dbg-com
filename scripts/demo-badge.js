/**
 * Demo badge: once the showcase notice (scripts/showcase-notice.js) is acknowledged, a small label
 * fixed in the bottom left corner of every page: "DEMO | Not a <brand> website" ("Keine Website
 * von <brand>" on German pages). Ported from moved-permanently/lh-com scripts/demo-badge.js.
 *
 * - Position fixed, no pointer events, the page's body font; it stays in that corner and never
 *   moves (styles/demo-badge.css).
 * - The label is aria-hidden; the same words are a visually hidden paragraph at the end of the
 *   page header (inside its banner landmark, read before <main>).
 */
import { ofBrand } from './brand.js';

export const BADGE_TAG = 'DEMO';

/** The badge's words for a brand in the page's language. */
export function badgeText(brand, htmlLang) {
  if (String(htmlLang || '').slice(0, 2).toLowerCase() === 'de') return `Keine Website ${ofBrand(brand)}`;
  return `Not ${/^[aeiou]/i.test(brand) && !/^eu/i.test(brand) ? 'an' : 'a'} ${brand} website`;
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
  // inside the page header's banner landmark, so it is read before the main content and no text
  // sits outside a landmark (axe: region); without a header, before <main> as before
  const header = document.querySelector('body > header');
  const main = document.querySelector('main');
  if (header) header.append(sr);
  else if (main) main.before(sr);
  else document.body.prepend(sr);
  document.body.append(badge);
  shrinkFrom(badge, from);
}
