/**
 * A picture's alt text as www writes it (order 178), except a file name: www gives some stage
 * pictures their file name as alt ("Stagemodul-Test-Image_1920x1080__02.jpg" on M7 Auction and
 * DB1 Ventures), which a screen reader reads out and which says nothing about the picture, so it
 * becomes an empty alt, as for a decorative picture. A missing alt is an empty one.
 */
const FILE_NAME = /^[^\s/]+\.(jpe?g|png|gif|svg|webp|tiff?|bmp)$/i;

export function altText(alt) {
  const a = String(alt ?? '').trim();
  return FILE_NAME.test(a) ? '' : String(alt ?? '');
}

export default altText;
