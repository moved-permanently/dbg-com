/**
 * The teaser-grid variant natural (order 146): a picture at its own size in a paragraph box, as
 * www's pictures inside a card's text without a ratio class (25 Jahre IPO's key-figure GIFs). A
 * card's own teaser picture (the annual report covers) is a full-width picture at the card's top.
 * The grid's first picture decides.
 * @param {Array<{ratio: boolean, inText: boolean}>} images the grid's pictures in order: ratio when
 *   it has a landscape_ratio / uncropped class, inText when it sits in .teaser-innerContent
 * @returns {boolean}
 */
export function naturalCards(images) {
  const first = (images || [])[0];
  return Boolean(first && !first.ratio && first.inText);
}

export default naturalCards;
