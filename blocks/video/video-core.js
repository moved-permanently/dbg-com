/**
 * video-core — pure helpers of the video block (no DOM), tested in test/video.test.mjs.
 */

/**
 * The poster for the player from an authored picture: the jpeg <source> whose media query
 * matches (or that has none), else the <img> src. The first url of a srcset is used.
 * @param {{type: string, media: string, srcset: string}[]} sources the picture's sources
 * @param {string} fallback the img src
 * @param {(query: string) => boolean} matches window.matchMedia(query).matches
 */
export function posterSource(sources, fallback, matches) {
  const hit = sources.find((s) => s.type === 'image/jpeg' && (!s.media || matches(s.media)));
  return hit ? hit.srcset.trim().split(/\s+/)[0] : fallback;
}

/**
 * The player's accessible name (order 200): the caption, else the poster's alt (the picture becomes
 * the poster and leaves the page, so its words would be lost); an empty alt adds nothing.
 * @param {string|null|undefined} caption the caption heading's text
 * @param {string|null|undefined} alt the poster picture's alt
 * @returns {string|null} the name, or null for none
 */
export function playerName(caption, alt) {
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  return clean(caption) || clean(alt) || null;
}

export default posterSource;
