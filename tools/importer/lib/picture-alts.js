/**
 * Alts written for www pictures whose words www's alt does not give (order 192). The financial
 * markets solutions references pages show the business areas picture (EN 2611452, DE 2611454) with
 * the alt "This is an embedded image"; the documents were given an alt saying what the picture
 * shows by hand (order 189), which a re-import lost. Such a picture, by its number (every size www
 * serves of it shares it), keeps the written alt when www's alt is a placeholder, empty or a file
 * name; www's own words stay. Any other picture keeps www's alt (lib/alt-text.js). The two
 * Prague location pictures with words in them (no alt on www) have one too. Order 194: the
 * pictures with words or figures behind www's placeholder alts (lib/written-alts.js), in the
 * page's language where a picture is shown on pages of both.
 */
import { altText } from './alt-text.js';
import { blobId } from './paths.js';

import WRITTEN from './written-alts.js';

/**
 * the alt of a www picture
 * @param {{src?: string, alt?: string, lang?: string, weak?: boolean}} [p] the picture's address,
 *   www's alt, the page's language (de, en: for a picture with an alt in each), and whether www's
 *   alt is weak (lib/weak-alt.js: it then counts as none)
 * @returns {string}
 */
export function pictureAlt({
  src = '', alt = '', lang = 'de', weak = false,
} = {}) {
  // a weak alt (lib/weak-alt.js, order 196) counts as none
  const own = weak ? '' : altText(alt);
  const entry = WRITTEN[blobId(src)];
  const written = entry && typeof entry === 'object' ? entry[lang] || entry.de : entry;
  // a single word of www's (the annual reports' "intro") says nothing either (order 194)
  if (written && (!own.trim() || !/\s/.test(own.trim()))) return written;
  return own;
}

export default pictureAlt;
