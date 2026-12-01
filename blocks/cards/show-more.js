/**
 * cards variant `more`: how many cards a list shows and which button it offers (www Insights:
 * 6 cards and "Mehr anzeigen"; opened, all of them and "Weniger anzeigen").
 * Unit tests: test/cards-more.test.mjs.
 * @param {number} total the list's cards
 * @param {boolean} open whether the reader opened the list
 * @param {number} [first] the cards shown closed
 * @returns {{shown: number, button: 'showMore'|'showLess'|null}} the label key of the button
 */
export function showMore(total, open, first = 6) {
  if (total <= first) return { shown: total, button: null };
  return open ? { shown: total, button: 'showLess' } : { shown: first, button: 'showMore' };
}

export default showMore;
