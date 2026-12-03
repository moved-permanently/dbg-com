/**
 * The cells of a columns (quote) row for a www blockquote (order 178): picture | quote text.
 * A quote without a portrait (M7 Auction's customer quotes) is one cell: an empty picture cell
 * took half the row, so the quote ran 281 px wide instead of www's 710.
 * picture: the picture cell, or null when the quote has none.
 */
export function quoteCells({ picture = null, text } = {}) {
  return picture ? [picture, text] : [text];
}

export default quoteCells;
