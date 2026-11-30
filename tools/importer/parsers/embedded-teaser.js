/* eslint-disable */
/* global WebImporter */
/* embedded-teaser: a row of www .teaserBox.embeddedTeaser boxes outside running text (Regulierung) ->
 * one teaser-grid (see embeddedTeaserBlock); the following sibling boxes are taken along. */
import { embeddedTeaserBlock } from './teaser-grid.js';

export default function parse(element, { document }) {
  const boxes = [element];
  let next = element.nextElementSibling;
  while (next?.matches('.teaserBox.embeddedTeaser') && element.matches('.embeddedTeaser')) { boxes.push(next); next = next.nextElementSibling; }
  const block = embeddedTeaserBlock(boxes, document);
  boxes.slice(1).forEach((b) => b.remove());
  element.replaceWith(block);
}
