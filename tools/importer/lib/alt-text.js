/**
 * A picture's alt text as www writes it (order 178), except a file name: www gives some stage
 * pictures their file name as alt ("Stagemodul-Test-Image_1920x1080__02.jpg" on M7 Auction and
 * DB1 Ventures), which a screen reader reads out and which says nothing about the picture, so it
 * becomes an empty alt, as for a decorative picture. A missing alt is an empty one. www's
 * placeholder "This is an embedded image" ("Dies ist ein eingebettetes Bild") is none either
 * (order 194).
 */
const FILE_NAME = /^[^\s/]+\.(jpe?g|png|gif|svg|webp|tiff?|bmp)$/i;
// www's placeholder for a picture in running text (order 194): no alt either
const PLACEHOLDER = /^(this is an embedded image|dies ist ein eingebettetes bild)$/i;

export function altText(alt) {
  const a = String(alt ?? '').trim();
  return FILE_NAME.test(a) || PLACEHOLDER.test(a) ? '' : String(alt ?? '');
}

export default altText;
