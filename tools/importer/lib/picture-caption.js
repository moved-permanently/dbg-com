/*
 * Picture captions (order 166): www writes a caption and its copyright line under a floated picture
 * (.pictureCaption-block inside the picture box: Börsengeschichte, the Clearstream explainers,
 * Bildung, Volontariat); the import dropped them. They go into the lightbox cell under the picture,
 * one paragraph per line, as www shows them. Unit tests: test/importer-picture-caption.test.mjs.
 */

/**
 * the caption's lines: spaces tidied, empty parts left out
 * @param {string[]|null} parts the caption's text parts (paragraphs, parts between breaks)
 * @returns {string[]}
 */
export function captionLines(parts) {
  return (parts || []).map((t) => String(t ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export default captionLines;
