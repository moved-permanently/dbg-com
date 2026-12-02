/*
 * The title of a www tile (order 131): a tile without a link keeps it as a heading, so the cards
 * block draws it as the card's title (bold 32/30 brand blue on tiles); a linked title stays the
 * link paragraph the block takes the card's link from. Magazine tiles (Careers key figures) and
 * var3 tiles (Inklusion & Chancengleichheit: ">17.000 Kolleg*innen") alike.
 * Unit tests: test/importer-card-title.test.mjs.
 */

/** the element for a tile's title: 'p' for a link, else 'h3' */
export const titleTag = (linked) => (linked ? 'p' : 'h3');

export default titleTag;
