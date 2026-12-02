/*
 * A lone www teaser card (order 131): without a picture of its own it is rich text in a box and
 * becomes page content (its title an <h2>), not a teaser-grid card. A picture inside its rich text
 * (Inklusion & Chancengleichheit: the quote's portrait) is the text's own and does not count; as a
 * card the four-column grid squeezed the text into one column and the quote stayed a raw table.
 * Unit tests: test/importer-teaser-textbox.test.mjs.
 */

/**
 * true when the run of cards is one card without its own picture
 * @param {{cards?: number, ownImages?: number}} box
 */
export function isTextBox(box) {
  const { cards, ownImages } = box || {};
  return cards === 1 && !ownImages;
}

export default isTextBox;
