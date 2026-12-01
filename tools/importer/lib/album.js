/**
 * www media library albums (pe15 media lightbox), order 97: each photo tile has a caption under
 * its title (role, then the © line, one <p> with <br>); every album is a three-up carousel.
 * Unit tests: test/importer-album.test.mjs.
 */

const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
  '&copy;': '©',
  '&ouml;': 'ö',
  '&auml;': 'ä',
  '&uuml;': 'ü',
  '&Ouml;': 'Ö',
  '&Auml;': 'Ä',
  '&Uuml;': 'Ü',
  '&szlig;': 'ß',
};

/** The lines of a tile caption (its paragraph's HTML): split at <br>, no tags, no empty lines. */
export function captionLines(html) {
  return String(html || '')
    .split(/<br\s*\/?>/i)
    .map((line) => line.replace(/<[^>]+>/g, '')
      .replace(/&[a-zA-Z#0-9]+;/g, (e) => ENTITIES[e] ?? e)
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean);
}

/** The teaser-grid variants of an album. */
export const albumVariants = () => ['cols-3', 'media', 'carousel'];

export default captionLines;
