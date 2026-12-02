/*
 * The picture beside a www document's text (order 140): a lightbox block, with or without zoom.
 * A teaser picture without the zoom container (Bildung: the "Bündnis Ökonomische Bildung" logo,
 * 346 x 181 on www) was dropped where the document sits in a page-tab panel; a picture inside the
 * rich text stays in the text. Unit tests: test/importer-row-picture.test.mjs.
 */

/**
 * true when the picture becomes a lightbox block of its own
 * @param {{zoom?: boolean, teaser?: boolean, image?: boolean, inText?: boolean}} pic
 */
export function rowPicture(pic) {
  const {
    zoom, teaser, image, inText,
  } = pic || {};
  if (inText) return false;
  return !!zoom || (!!teaser && !!image);
}

export default rowPicture;
