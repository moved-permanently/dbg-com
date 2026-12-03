/**
 * The teaser-grid variants of a run of www contact tiles (pure, so the importer and the tests
 * share it).
 * @param {string} columnClass the class of the tiles' grid column (grid6Col / gridHalfCol: cols-2,
 *   grid4Col: cols-3, else cols-4)
 * @param {string[]} tileClasses each tile's .contact-block classes, in order
 * @returns {string[]} cols-N, contact, then person (no highlighted address box, teaserSpecial),
 *   light-blue (the first box is www's light-blue one: AGM, Kontakt) and column (the portrait
 *   above the text: www column-view)
 */
export function contactVariants(columnClass, tileClasses) {
  const col = String(columnClass || '');
  const tiles = (tileClasses || []).map((c) => String(c || '').split(/\s+/));
  let cols = 'cols-4';
  if (/grid6Col|gridHalfCol/.test(col)) cols = 'cols-2';
  else if (/grid4Col/.test(col)) cols = 'cols-3';
  const variants = [cols, 'contact'];
  if (!tiles.some((t) => t.includes('teaserSpecial'))) variants.push('person');
  if (tiles[0]?.includes('light-blue')) variants.push('light-blue');
  // the portrait above the text on every width (www column-view: the QSB / QAR tabs, order 189)
  if (variants.includes('person') && tiles.length && tiles.every((t) => t.includes('column-view'))) variants.push('column');
  return variants;
}

export default contactVariants;
