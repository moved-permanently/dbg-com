/*
 * www's p--heading-3 sub-headings (order 127): www draws them bold 17/24 grey (16/22 on phones),
 * as a paragraph. The importer keeps them paragraphs (not headings) and makes them bold
 * (<p><strong>), unless www's markup already is all bold, or the paragraph is only a link (Edge
 * Delivery makes a paragraph of only a bold link a button).
 * Unit tests: test/importer-subhead.test.mjs.
 */

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * true when the bold parts of a paragraph make up its whole text
 * @param {string} text the paragraph's text
 * @param {string[]} boldTexts the texts of its strong/b elements
 */
export function allBold(text, boldTexts) {
  const t = norm(text);
  return !!t && norm((boldTexts || []).join(' ')) === t;
}

/**
 * true for a www p--heading-3 paragraph with text that is not all bold yet and not only a link
 * @param {{className?: string, text?: string, boldTexts?: string[], linkOnly?: boolean}} p
 */
export function needsStrong(p) {
  const {
    className, text, boldTexts, linkOnly,
  } = p || {};
  return /(^|\s)p--heading-3(\s|$)/.test(className || '') && !linkOnly && !!norm(text) && !allBold(text, boldTexts);
}

export default needsStrong;
