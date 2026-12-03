/**
 * Alts written for www pictures whose words www's alt does not give (order 192). The financial
 * markets solutions references pages show the business areas picture (EN 2611452, DE 2611454) with
 * the alt "This is an embedded image"; the documents were given an alt saying what the picture
 * shows by hand (order 189), which a re-import lost. Such a picture, by its number (every size www
 * serves of it shares it), keeps the written alt when www's alt is a placeholder, empty or a file
 * name; www's own words stay. Any other picture keeps www's alt (lib/alt-text.js).
 */
import { altText } from './alt-text.js';
import { blobId } from './paths.js';

const PLACEHOLDER = /^(this is an embedded image|dies ist ein eingebettetes bild)$/i;

const WRITTEN = {
  2611452: 'Business areas around Information technology: Trading & Clearing (financial derivatives, '
    + 'commodities, cash equities, FX/digital assets, market data, execution and analytics), Securities '
    + 'Services (settlement and custody, collateral and liquidity management), Investment Management '
    + 'Solutions (software solutions, ESG data and research, indices), Fund Services (fund processing and '
    + 'distribution, fund data)',
  2611454: 'Geschäftsfelder um Information Technology: Trading & Clearing (Finanzderivate, Commodities, '
    + 'Wertpapiere, FX/digitale Assets, Marktdaten, Handelsausführung und Analysen), Securities Services '
    + '(Abwicklung und Verwahrung, Sicherheiten- und Liquiditätsmanagement), Investment Management '
    + 'Solutions (Software Solutions, ESG-Daten und Research, Index), Fund Services (Fondsabwicklung und '
    + '-distribution, Fondsdaten)',
};

/**
 * the alt of a www picture
 * @param {{src?: string, alt?: string}} [p] the picture's address and www's alt
 * @returns {string}
 */
export function pictureAlt({ src = '', alt = '' } = {}) {
  const own = altText(alt);
  const written = WRITTEN[blobId(src)];
  if (written && (!own.trim() || PLACEHOLDER.test(own.trim()))) return written;
  return own;
}

export default pictureAlt;
