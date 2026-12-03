/**
 * The DA copy of a www picture (order 192). The importer's picture lookup (data/dbg-media.js,
 * built by dev/build-data.mjs) is keyed on www's picture number, which every size www serves of a
 * picture shares. The financial markets solutions references picture is in DA at 346 px (as
 * another page shows it) and at 1280 px (as the references pages show it); the lookup took the
 * first file found, the small one, so a re-import brought it back. A number with several copies
 * maps to the widest copy of the first found's shape; a file of another shape is another crop
 * (the inclusion pages' 1600 x 420 banner beside its 1920 x 1080 picture) and does not replace
 * it. Copies of the same width keep the first found.
 */

/**
 * the pixel size of a PNG, JPEG or GIF file; 0 x 0 for anything else
 * @param {Buffer|Uint8Array} buf the file's bytes
 * @returns {{width: number, height: number}}
 */
export function imageSize(buf) {
  const none = { width: 0, height: 0 };
  if (!buf || buf.length < 10) return none;
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const u16 = (i) => b[i] * 256 + b[i + 1];
  // PNG: the IHDR chunk (big-endian width, height at bytes 16-23)
  if (b.length >= 24 && b.toString('latin1', 1, 4) === 'PNG') {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  // GIF: the logical screen (little-endian width, height at bytes 6-9)
  if (b.toString('latin1', 0, 3) === 'GIF') return { width: b[6] + b[7] * 256, height: b[8] + b[9] * 256 };
  // JPEG: the first frame header (SOF0-SOF15 but DHT, JPG, DAC): height, then width
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 <= b.length) {
      if (b[i] !== 0xff) return none;
      const marker = b[i + 1];
      const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (frame) return { width: u16(i + 7), height: u16(i + 5) };
      i += 2 + u16(i + 2);
    }
  }
  return none;
}

/** the pixel width of a PNG, JPEG or GIF file; 0 for anything else */
export function imageWidth(buf) {
  return imageSize(buf).width;
}

// the same shape: width / height within 3 % (www rounds the heights of its sizes)
const sameShape = (a, b) => !a.height || !b.height
  || Math.abs(a.width / a.height - b.width / b.height) <= 0.03 * (a.width / a.height);

/**
 * the picture lookup: picture number -> the path of the widest copy of the first found's shape
 * @param {{id: string, path: string, width: number, height?: number}[]} copies in the order found
 * @returns {Object<string, string>}
 */
export function largestCopies(copies) {
  const first = {};
  const best = {};
  copies.forEach((c) => {
    const copy = { path: c.path, width: c.width || 0, height: c.height || 0 };
    if (!first[c.id]) {
      first[c.id] = copy;
      best[c.id] = copy;
      return;
    }
    if (copy.width > best[c.id].width && sameShape(copy, first[c.id])) best[c.id] = copy;
  });
  return Object.fromEntries(Object.entries(best).map(([id, c]) => [id, c.path]));
}

export default largestCopies;
