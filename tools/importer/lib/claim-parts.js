/**
 * What an instance of a block claims (order 192). An element is claimed once, never inside one
 * already claimed. One that holds an element claimed before was not claimed at all, so what it
 * held besides was dropped: www's derivatives market page keeps its intro and its in-page tabs
 * in one document teaser, the tabs are claimed first, and the intro was lost. With `descend`
 * (the text containers) such an element gives its other parts instead: each child that holds
 * nothing claimed is claimed on its own, a child that does is opened in turn. `part` says which
 * of those children it takes (the others stay for the blocks after it: the further-information
 * box beside the text is a block of its own).
 * @param {Element} element the instance found
 * @param {Element[]} claimed the elements claimed before
 * @param {{descend?: boolean, part?: (child: Element) => boolean}} [options]
 * @returns {Element[]} the elements to claim, in page order
 */
export function claimParts(element, claimed, { descend = true, part = () => true } = {}) {
  if (claimed.some((c) => c === element || c.contains(element))) return [];
  const held = claimed.filter((c) => element.contains(c));
  if (!held.length) return [element];
  if (!descend) return [];
  return [...element.children].flatMap((child) => {
    if (held.some((c) => child.contains(c))) return claimParts(child, held, { descend, part });
    return part(child) ? [child] : [];
  });
}

export default claimParts;
