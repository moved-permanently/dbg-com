/**
 * A www headline container further down a page that holds only a subheadline (order 146): its
 * section gets the style "subheadline", drawn roman 24/28 (18/24 on phones) as www draws
 * h2.subheadline. The container with the page title (h1 + h2) needs no style.
 * @param {{title?: string, sub?: string}} [c] the container's h1 text and subheadline text
 * @returns {string} the section style, or ''
 */
export function subheadlineStyle(c) {
  const { title = '', sub = '' } = c || {};
  return String(sub).trim() && !String(title).trim() ? 'subheadline' : '';
}

export default subheadlineStyle;
