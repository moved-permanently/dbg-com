/*
 * stage — the pure parts of the hero carousel's sizing (order 211), tested in
 * test/stage-height-211.test.mjs.
 */

/** a video slide's box: 16:9 */
export const VIDEO_SIZE = { width: 16, height: 9 };

/** a picture's { width, height } from its width and height attributes; null without both */
export function sizeFromAttributes(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0) || !(h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  return { width: w, height: h };
}

/**
 * the size that sets the stage's height: of the slides' visuals ({ width, height }, 'video' for
 * a video slide, null without a usable size), the one tallest for its width (www: the tallest
 * picture at its natural ratio sets the row, every slide stretches to it); null for none
 */
export function tallestRatio(items) {
  return (items || [])
    .map((item) => (item === 'video' ? VIDEO_SIZE : item))
    .filter((s) => s && s.width > 0 && s.height > 0)
    .reduce((best, s) => (!best || s.height / s.width > best.height / best.width ? s : best), null);
}

/**
 * the copy fit (source chunk 11): the top margin a slide's copy needs when, laid over the
 * picture (overlay), it does not fit below its default top margin: max(boxHeight - copyHeight
 * - marginBottom, 10) px; null when it fits (half a pixel of rounding allowed), when the copy
 * sits under the picture, and while the box is hidden (height 0)
 */
export function copyMarginTop({
  overlay, boxHeight, copyHeight, marginTop, marginBottom,
}) {
  if (!overlay || !(boxHeight > 0)) return null;
  if (boxHeight + 0.5 >= copyHeight + marginTop + marginBottom) return null;
  return `${Math.max(Math.round(boxHeight - copyHeight - marginBottom), 10)}px`;
}

/** the slide a track scrolled to scrollLeft shows, its slides width wide (0 … count - 1) */
export function slideIndexAt(scrollLeft, width, count) {
  if (!(width > 0) || !(count > 0)) return 0;
  return Math.min(Math.max(Math.round(scrollLeft / width), 0), count - 1);
}
