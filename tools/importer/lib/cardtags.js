/**
 * The tag line of a www magazine item (Insights: Podcast, Corporate, …): its tags trimmed, empty
 * and repeated ones dropped, joined by ", " (the cards block, variant tags, splits it back).
 * @param {string[]} texts the tag texts in order
 * @returns {string} e.g. "Corporate, Engagement"; "" without tags
 */
export function tagLine(texts) {
  const seen = new Set();
  return (texts || [])
    .map((t) => String(t || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t && !seen.has(t) && seen.add(t))
    .join(', ');
}

export default tagLine;
