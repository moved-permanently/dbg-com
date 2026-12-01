/*
 * The share image (Image metadata) of an imported group page (order 103). Without an Image row
 * Edge Delivery chooses one itself, and on three press releases it took the first linked photo,
 * a URL on www.deutsche-boerse.com ("a high-resolution photo of …"). So the importer names it:
 * www's own og:image, else the first photo the text links; either goes into the Image row as an
 * image, which the import copies into DA media like every other image. Unit tests:
 * test/importer-shareimage.test.mjs.
 */

const PHOTO = /\.(jpe?g|png|webp|gif)(\?|#|$)/i;

/** the share image's absolute URL, or null (then Edge Delivery takes the content's first image) */
export function shareImage({ og = null, links = [], url }) {
  if (og && og.trim()) return new URL(og.trim(), url).href;
  const photo = links.map((href) => {
    if (!href || /^(mailto|tel|javascript|data):/i.test(href) || href.startsWith('#')) return null;
    try {
      const abs = new URL(href, url);
      return /^https?:$/.test(abs.protocol) && PHOTO.test(abs.pathname + abs.search) ? abs.href : null;
    } catch (e) {
      return null;
    }
  }).find(Boolean);
  if (photo) return photo;
  return null;
}

export default shareImage;
