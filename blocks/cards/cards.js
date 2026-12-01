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
 *   `more` — www's blog search list (Insights): 6 cards and a "Mehr anzeigen" / "Show more"
 *   button for the rest, "Weniger anzeigen" / "Show less" once open (show-more.js).
 *   `figures` — key figures (Careers: Employees >17,000): the figure large and blue. A card
 *   without a link (these tiles) gets no arrow.
 *   `tags` — www's Insights cards: a paragraph before the title holds the card's tags,
 *   separated by commas ("Podcast", "Corporate, Engagement"); they show as www's grey chips.
 */

import { pageLabel } from '../../scripts/labels.js';
import { showMore } from './show-more.js';
import { splitTags } from './tags.js';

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

/** variant tags: www's tag list (.tag-list), one chip per tag */
function tagList(p) {
  const ul = document.createElement('ul');
  ul.className = 'card-tags';
  splitTags(text(p)).forEach((t) => {
    const li = document.createElement('li');
    li.textContent = t;
    ul.append(li);
  });
  return ul.children.length ? ul : null;
}

function buildCard(row, { tags = false } = {}) {
  const pic = row.querySelector('picture') || row.querySelector('img');
  const blocks = [...row.querySelectorAll(`${HEADINGS}, p, ul, ol`)]
    .filter((n) => !n.parentElement.closest(`${HEADINGS}, p, ul, ol`))
    .filter((n) => !n.querySelector('picture, img'));
  let title = blocks.find((n) => /^H\d$/.test(n.tagName));
  let href = null;
  if (!title) title = blocks.find((n) => n.tagName === 'P' && onlyLink(n));
  const titleLink = title ? title.querySelector('a[href]') : null;
  if (titleLink) href = titleLink.getAttribute('href');
  // variant tags: a paragraph without a link before the title is the card's tag line
  const tagP = tags && title
    ? blocks.slice(0, blocks.indexOf(title)).find((n) => n.tagName === 'P' && !n.querySelector('a'))
    : null;
  const rest = blocks.filter((n) => n !== title && n !== tagP);
  const linkOnly = rest.filter((n) => n.tagName === 'P' && onlyLink(n));
  if (!href && linkOnly.length) href = onlyLink(linkOnly[0]).getAttribute('href');

  const card = document.createElement(href ? 'a' : 'div');
  card.className = 'card';
  if (href) card.href = href;
  if (pic) card.append(wrapNode(pic.closest('picture') || pic, 'card-media'));
  const body = wrapNode(null, 'card-body');
  const chips = tagP ? tagList(tagP) : null;
  if (chips) body.append(chips);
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
  // the arrow marks a card that links somewhere; a key-figure tile (no link) has none, as on www
  if (href) {
    const arrow = document.createElement('i');
    arrow.className = 'icon icon-arrow-right';
    arrow.setAttribute('aria-hidden', 'true');
    card.append(arrow);
  }
  const li = document.createElement('li');
  li.append(card);
  return li;
}

// variant `more` (www's blog search list, Insights): the first cards and a button that shows
// the rest and hides them again; hidden cards' lazy images load only once they are shown
function addShowMore(block, ul) {
  const cards = [...ul.children];
  if (!showMore(cards.length, false).button) return;
  ul.id = ul.id || `cards-${Math.random().toString(36).slice(2, 8)}`;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.setAttribute('aria-controls', ul.id);
  const render = (open) => {
    const { shown, button: key } = showMore(cards.length, open);
    cards.forEach((li, i) => { li.hidden = i >= shown; });
    button.setAttribute('aria-expanded', String(open));
    const icon = document.createElement('i');
    icon.className = `icon icon-arrow-${open ? 'up' : 'down'}`;
    icon.setAttribute('aria-hidden', 'true');
    button.replaceChildren(pageLabel(key), icon);
  };
  button.addEventListener('click', () => render(button.getAttribute('aria-expanded') !== 'true'));
  render(false);
  const wrap = document.createElement('div');
  wrap.className = 'cards-more';
  wrap.append(button);
  block.append(wrap);
}

export default function decorate(block) {
  if (block.querySelector(':scope > ul.card-grid')) return;
  const ul = document.createElement('ul');
  ul.className = 'card-grid';
  [...block.children].forEach((row) => {
    if (text(row) || row.querySelector('picture, img')) {
      ul.append(buildCard(row, { tags: block.classList.contains('tags') }));
    }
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
  if (block.classList.contains('more')) addShowMore(block, ul);
}
