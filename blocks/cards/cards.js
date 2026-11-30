/**
 * cards — teaser card grid (source .magazine-item, prototype .card-grid / .card).
 *
 * Authoring rows — one per card:
 *   cell 1: the card image (<picture>)
 *   cell 2: the card title as a link (the whole card links there), then the text
 *           paragraph(s); a heading may stand in for the title paragraph
 * Variants: the default is the landing "Aktuelle Themen" grid (4 / 2 / 1 columns);
 *   further looks go behind a variant class with their CSS scoped to `.cards.<variant>`.
 *   `listing` — the listing pages' magazine-collection row (same card look; keeps the
 *   source's empty collection-title spacing above the grid when no title h2 is authored
 *   before the block). `half` / `quarter` are emitted by the listing encoder for the
 *   source's gridHalfCol / gridAbsoluteQuarterCol rows (styled by the cluster-listing unit).
 */

const text = (el) => (el ? el.textContent.trim() : '');
const HEADINGS = 'h1, h2, h3, h4, h5, h6';

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

function onlyLink(p) {
  const a = p.querySelector('a[href]');
  return a && text(a) === text(p) ? a : null;
}

function buildCard(row) {
  const pic = row.querySelector('picture') || row.querySelector('img');
  const blocks = [...row.querySelectorAll(`${HEADINGS}, p, ul, ol`)]
    .filter((n) => !n.parentElement.closest(`${HEADINGS}, p, ul, ol`))
    .filter((n) => !n.querySelector('picture, img'));
  let title = blocks.find((n) => /^H\d$/.test(n.tagName));
  let href = null;
  if (!title) title = blocks.find((n) => n.tagName === 'P' && onlyLink(n));
  const titleLink = title ? title.querySelector('a[href]') : null;
  if (titleLink) href = titleLink.getAttribute('href');
  const rest = blocks.filter((n) => n !== title);
  const linkOnly = rest.filter((n) => n.tagName === 'P' && onlyLink(n));
  if (!href && linkOnly.length) href = onlyLink(linkOnly[0]).getAttribute('href');

  const card = document.createElement(href ? 'a' : 'div');
  card.className = 'card';
  if (href) card.href = href;
  if (pic) card.append(wrapNode(pic.closest('picture') || pic, 'card-media'));
  const body = wrapNode(null, 'card-body');
  if (title) {
    // EW6: card-as-link — the href is read, the inner anchor unwrapped
    if (titleLink) titleLink.replaceWith(...titleLink.childNodes);
    body.append(wrapNode(title, 'card-title'));
  }
  rest.forEach((n) => {
    if (href) n.querySelectorAll('a[href]').forEach((a) => a.replaceWith(...a.childNodes));
    body.append(wrapNode(n, 'card-text'));
  });
  card.append(body);
  const arrow = document.createElement('i');
  arrow.className = 'icon icon-arrow-right';
  arrow.setAttribute('aria-hidden', 'true');
  card.append(arrow);
  const li = document.createElement('li');
  li.append(card);
  return li;
}

export default function decorate(block) {
  if (block.querySelector(':scope > ul.card-grid')) return;
  const ul = document.createElement('ul');
  ul.className = 'card-grid';
  [...block.children].forEach((row) => {
    if (text(row) || row.querySelector('picture, img')) ul.append(buildCard(row));
  });
  // variant `sub-first` (added by cluster-landing, additive): tiles whose source subheadline
  // (e.g. "Finanzkalender") stands above the headline — the first text moves before the title
  if (block.classList.contains('sub-first')) {
    ul.querySelectorAll('.card-body').forEach((body) => {
      const t = body.querySelector(':scope > .card-title');
      const sub = body.querySelector(':scope > .card-text');
      if (t && sub) body.insertBefore(sub, t);
    });
  }
  block.replaceChildren(ul);
}
