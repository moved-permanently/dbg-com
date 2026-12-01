/**
 * variant tags (www's Insights list): the paragraph before a card's title holds the card's tags,
 * separated by commas; they become www's grey chips.
 * @param {string} line the authored tag line
 * @returns {string[]} the tags, trimmed, without empty parts or repeats
 */
export function splitTags(line) {
  const seen = new Set();
  return String(line || '')
    .split(',')
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter((t) => t && !seen.has(t) && seen.add(t));
}

export default splitTags;
