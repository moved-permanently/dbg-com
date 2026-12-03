/*
 * The size of a www picture beside the text (order 166): www floats it left (float--left on the
 * picture box) as its 346 px rendition; the import made it a full-width lightbox (Purpose, the
 * explainers: 111-135 % of www's height at 1280). Variant small sizes it as www does; natural keeps
 * the file's own proportions, as www shows it unless its rendition is a ratio crop (Publications
 * keep their 5:3 crop, order 97). The original file (no rendition) www draws at its own size, also
 * in a quarter-column grid item (Börsengeschichte's actors graphic, 690 px): no variant.
 * Unit tests: test/importer-lightbox-size.test.mjs.
 */

/**
 * the lightbox-image variants of a www picture
 * @param {{floatLeft?: boolean, rendition?: string|null}} pic rendition: the size part of a www
 *   /resource/image/<id>/ URL, as "uncropped/346/0" (null for the original file)
 * @returns {string[]}
 */
export function pictureVariants(pic) {
  const { floatLeft, rendition } = pic || {};
  if (!floatLeft) return [];
  const m = /^([a-z0-9_]+)\/(\d+)\/(\d+)$/i.exec(String(rendition ?? ''));
  const width = m ? Number(m[2]) : null;
  if (!width || width > 346) return [];
  return m && /ratio/i.test(m[1]) ? ['small'] : ['small', 'natural'];
}

export default pictureVariants;
