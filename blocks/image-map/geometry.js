/*
 * Geometry of the image-map block (order 143): an area written as "circle x,y,r" or
 * "rect x1,y1,x2,y2" in the picture's own pixels, laid over the picture in percent of its size
 * (base "1532 x 1200"), so it scales with the picture. Unit tests: test/image-map.test.mjs.
 */

/** "circle 591,232,92" -> { shape, coords } (null when it is no circle or rectangle) */
export function parseArea(value) {
  const m = /^\s*(circle|rect)\s+([\d.,\s]+)$/i.exec(String(value || ''));
  if (!m) return null;
  const shape = m[1].toLowerCase();
  const coords = m[2].split(',').map((n) => Number(n.trim())).filter((n) => Number.isFinite(n));
  if ((shape === 'circle' && coords.length !== 3) || (shape === 'rect' && coords.length !== 4)) return null;
  return { shape, coords };
}

/** "1532 x 1200" -> { width, height } (null when it is no size) */
export function parseBase(value) {
  const m = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i.exec(String(value || ''));
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

/** the area's box in percent of the picture: { left, top, width, height, round } */
export function areaBox(area, base) {
  if (!area || !base || !base.width || !base.height) return null;
  const { width: W, height: H } = base;
  const [a, b, c, d] = area.coords;
  const pct = (n, of) => (n / of) * 100;
  if (area.shape === 'circle') {
    return {
      left: pct(a - c, W),
      top: pct(b - c, H),
      width: pct(2 * c, W),
      height: pct(2 * c, H),
      round: true,
    };
  }
  return {
    left: pct(a, W), top: pct(b, H), width: pct(c - a, W), height: pct(d - b, H), round: false,
  };
}

export default areaBox;
