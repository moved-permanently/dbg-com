/*
 * The further-information band (order 166): the box of an explainer or insight article stands as a
 * band across the page, and so does www's grey "Weitere Informationen" box before the footer
 * (dbg-footer-before-content-section: HV 2021, DB1 Ventures), which the import used to drop with
 * the footer. Unit tests: test/importer-further-band.test.mjs.
 */

/**
 * @param {{article?: boolean, beforeFooter?: boolean}} box
 * @returns {string[]}
 */
export function furtherVariants(box) {
  const { article, beforeFooter } = box || {};
  return article || beforeFooter ? ['band'] : [];
}

export default furtherVariants;
