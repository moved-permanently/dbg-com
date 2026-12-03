/**
 * A section break between the page title and its text (order 182). A heading right under the
 * title is the subheadline (our h1 + h2, drawn roman 24/28 as www's h2.subheadline). When www's
 * title has no subheadline and the text it is followed by starts with a label (p.p--heading-2,
 * bold 30/40: Time Services, Adressen, Reports), that label would become h1 + h2 and be drawn as a
 * subheadline; the text then starts a section of its own, where the label is an ordinary heading,
 * as on the pages whose label already opens its own section. The legal pages draw the label under
 * their title themselves (template legal, order 152).
 * @param {{title?: string, sub?: string, firstHeading?: boolean, legal?: boolean}} [c]
 * @returns {boolean} whether the text starts in a new section
 */
export function titleBreak(c) {
  const {
    title = '', sub = '', firstHeading = false, legal = false,
  } = c || {};
  return !!String(title).trim() && !String(sub).trim() && !!firstHeading && !legal;
}

export default titleBreak;
