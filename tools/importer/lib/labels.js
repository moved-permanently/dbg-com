/*
 * www's p--heading-2 labels (order 123). www draws them by context: bold 17/40 brand blue in
 * accordion items, in-page tab panels and on page-tab pages, bold 30/40 in plain content. Each
 * context gets the heading level that renders so on the group site: h4 in accordions and in-page
 * panels (styles.css h4, order 106), h3 in page-tab panels (tabs.css), h2 in plain content (www's
 * 30/40 is our h2). The page's heading pass (lib/headings.js) keeps the order valid. On the legal
 * pages (order 152) the parts are p--heading-1 (h2, drawn at h1 size) and a p--heading-2 label sits
 * one level under them, as h3.
 * Unit tests: test/importer-labels.test.mjs.
 */

/**
 * the context of a label: an accordion item first, then an in-page tab panel, then a page-tab page
 * @param {{accordion?: boolean, panel?: boolean, legal?: boolean, pageTabs?: boolean}} where
 * @returns {'accordion'|'panel'|'legal'|'pagetab'|'plain'}
 */
export function labelContext(where) {
  const w = where || {};
  if (w.accordion) return 'accordion';
  if (w.panel) return 'panel';
  if (w.legal) return 'legal';
  if (w.pageTabs) return 'pagetab';
  return 'plain';
}

const LEVELS = {
  accordion: 4, panel: 4, legal: 3, pagetab: 3, plain: 2,
};

/** the heading level of a label in its context (2 when unknown) */
export const labelLevel = (context) => LEVELS[context] || 2;

/**
 * how many empty lines an empty www label keeps (order 168): www draws a p--heading-1/2 holding
 * only a break as an empty line of its size (70 px at 1280, 60 at 390), a p--heading-3 as 41 / 38
 * px; our empty line (a zero-width space paragraph) is 41 / 38 px: 2 for heading-1/2, 1 for
 * heading-3, 0 for a label with text or a picture, or no label. The older rules keep the space
 * they give an empty component (after a table: spaced, order 131; between text and a label: one
 * line, order 159): 0 there; and only labels in running text count (inText false: 0).
 * Unit tests: test/importer-empty-label.test.mjs.
 * @param {string|null} className @param {string|null} html the label's inner HTML
 * @param {{inText?: boolean, afterTable?: boolean, lineBefore?: boolean}} [where]
 */
export function emptyLabelLines(className, html, where = {}) {
  const { inText, afterTable, lineBefore } = where || {};
  if (inText === false || afterTable || lineBefore) return 0;
  const level = (/(?:^|\s)p--heading-(\d)(?:\s|$)/.exec(String(className ?? '')) || [])[1];
  if (!level) return 0;
  const h = String(html ?? '');
  if (/<(img|picture|svg|video|iframe)\b/i.test(h)) return 0;
  if (h.replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0|\s/gi, '') !== '') return 0;
  return level === '3' ? 1 : 2;
}

export default labelLevel;
