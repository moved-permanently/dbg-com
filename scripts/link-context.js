/**
 * Context for generic link texts (order 67): "Mehr", "Read more" and the like say nothing about
 * where they lead, for search engines (Lighthouse link-text) and screen readers alike. The link
 * gets the heading it belongs to as visually hidden text ("Read more – Analyst and Investor
 * Conference"); what is shown does not change. Used by the footer, header and stage blocks.
 * Unit tests: test/link-context.test.mjs.
 */

const GENERIC = new Set([
  'mehr', 'mehr erfahren', 'mehr lesen', 'weiterlesen', 'weiter', 'hier', 'details', 'zum artikel',
  'mehr informationen', 'weitere informationen', 'mehr infos', 'zum beitrag',
  'more', 'read more', 'learn more', 'find out more', 'continue reading', 'click here', 'here',
  'more information', 'more info', 'view more', 'see more',
]);
const MAX = 120;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** a link text that names no target (German or English), arrows and punctuation aside */
export const isGeneric = (text) => GENERIC.has(clean(text).toLowerCase().replace(/[\s→›»>.:…]+$/u, ''));

/** the hidden suffix for a link text under `heading`: " – heading", or '' when none is needed */
export function contextFor(text, heading) {
  const h = clean(heading).slice(0, MAX);
  if (!isGeneric(text) || !h || h.toLowerCase() === clean(text).toLowerCase()) return '';
  return ` – ${h}`;
}

/** appends the context to a link (once), as text that is read but not shown */
export function addLinkContext(a, heading) {
  if (!a || a.querySelector(':scope > .link-context')) return;
  const suffix = contextFor(a.textContent, heading);
  if (!suffix) return;
  const span = document.createElement('span');
  span.className = 'link-context';
  span.textContent = suffix;
  a.append(span);
}
