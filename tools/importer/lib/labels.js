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

export default labelLevel;
