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

export default posterSource;
