/**
 * The showcase's brands: the brand of a host (brandFor) and its German "of" form (ofBrand).
 */

/** The brand a host belongs to. */
export function brandFor(hostname) {
  const host = String(hostname || '').toLowerCase();
  return /(^|\.|--)(dbg-)?eurex(\.|--)/.test(host) ? 'Eurex' : 'Deutsche Börse Group';
}

/** "der Deutsche Börse Group", "von Eurex": the brand after "Website" in German. */
export const ofBrand = (brand) => (/group$/i.test(brand) ? `der ${brand}` : `von ${brand}`);
