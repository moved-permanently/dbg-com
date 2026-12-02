/*
 * Metadata of a new group page (no German twin to copy it from). Unit tests:
 * test/importer-pagemeta.test.mjs.
 *
 * As the existing pages have it: detail pages (no stage, no card landing at the top) use the
 * static template; investor relations and media pages carry their section's sidebar contact
 * (the -en fragment on English pages); meta pages are static without the footer's brands strip.
 */

/** the metadata rows for a page path and what its www page starts with */
export function pageMeta(path, { stage, landing }) {
  const en = /^\/dbg-en(\/|$)/.test(path);
  if (/^\/dbg-(de|en)\/meta\//.test(path)) return { Template: 'static', 'footer-brands': 'off' };
  const meta = {};
  if (!stage && !landing) meta.Template = 'static';
  let section = null;
  if (/^\/dbg-(de|en)\/investor-relations\//.test(path)) section = 'ir';
  else if (/^\/dbg-(de|en)\/media\//.test(path)) section = 'media';
  if (section) meta['sidebar-contact'] = `/fragments/sidebar-contact-${section}${en ? '-en' : ''}`;
  return meta;
}

/**
 * The template of an article page (order 148): explainers and insights, whose text labels take the
 * paragraph margin (1em) as on www; '' for every other page.
 * @param {string} path the page path
 * @returns {'article'|''}
 */
export function articleTemplate(path) {
  return /^\/dbg-(de|en)\/media\/news-stories\/(explainers|news-stories-insights)\/.+/.test(String(path || '')) ? 'article' : '';
}

/** the six legal pages (order 148 / 152), German and English */
const LEGAL = /^\/dbg-(de|en)\/meta\/(impressum|datenschutz|urheberrechte|imprint|privacy-notice|intellectual-property-rights-and-rights-of-use)$/;

/**
 * The template of a legal page (order 152): its p--heading-1 labels take www's h1 size and a
 * paragraph's 1em margin; '' for every other page.
 * @param {string} path the page path
 * @returns {'legal'|''}
 */
export function legalTemplate(path) {
  return LEGAL.test(String(path || '')) ? 'legal' : '';
}

export default pageMeta;
