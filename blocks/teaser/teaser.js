/**
 * teaser — image + copy teaser (source .teaserStandard).
 *
 * Authoring: one row (or several) holding, in any cells: a <picture>, a heading,
 *   optional text paragraphs / a list, and the CTA(s) as bold links (decorated .button).
 * Variants:
 *   default      — split: image left, dark copy panel right (press subscription teaser)
 *   `background` — the image fills the band behind the copy (principles teaser)
 */

import { addLinkContext } from '../../scripts/link-context.js';

const text = (el) => (el ? el.textContent.trim() : '');

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .teaser-copy')) return;
  const pic = block.querySelector('picture') || block.querySelector('img');
  const nodes = [...block.querySelectorAll('h1, h2, h3, h4, h5, h6, p, ul, ol')]
    .filter((n) => !n.parentElement.closest('h1, h2, h3, h4, h5, h6, p, ul, ol'))
    .filter((n) => !n.querySelector('picture, img') || text(n));
  const media = wrapNode(pic ? (pic.closest('picture') || pic) : null, 'teaser-media');
  const copy = wrapNode(null, 'teaser-copy');
  let actions = null;
  nodes.forEach((n) => {
    if (n.tagName === 'P' && n.querySelector('a[href]') && text(n) === text(n.querySelector('a'))) {
      if (!actions) actions = wrapNode(null, 'btn-row');
      actions.append(n);
    } else if (/^H\d$/.test(n.tagName)) {
      copy.append(wrapNode(n, 'teaser-headline'));
    } else if (text(n)) {
      copy.append(wrapNode(n, 'teaser-text'));
    }
  });
  if (actions) {
    // "MORE INFORMATION" / "Mehr erfahren" names no target: the teaser's heading as hidden context
    const heading = copy.querySelector('.teaser-headline')?.textContent;
    actions.querySelectorAll('a').forEach((a) => addLinkContext(a, heading));
    copy.append(actions);
  }
  block.replaceChildren(...(pic ? [media] : []), copy);
}
