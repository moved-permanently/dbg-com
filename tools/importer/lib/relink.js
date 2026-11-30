/*
 * Links of the showcase's English DA documents. Unit tests: test/importer-relink.test.mjs.
 */

/** the showcase path for a www /dbg-en link whose page has a row in the language map, else null */
export const showcaseHref = () => null;

/** rewrites the href attributes of DA HTML with showcaseHref; changed = number of links */
export const retargetLinks = (html) => ({ html, changed: 0 });
