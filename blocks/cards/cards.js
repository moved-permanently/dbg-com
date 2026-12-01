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
 *   separated by commas ("Podcast", "Corporate, Engagement"); they show as www's grey chips,
 *   and a filter row above the cards ("Alle (153)", "Podcast (53)" …, filter.js) shows one
 *   topic's cards at a time, kept in the address as ?topic=.
 */

import { pageLabel } from '../../scripts/labels.js';
import { showMore } from './show-more.js';
import { splitTags } from './tags.js';
import {
  topicCounts, rowTopics, activeTopic, filterHref, matching, filterLabels,
} from './filter.js';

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
// the rest and hides them again; hidden cards' lazy images load only once they are shown.
// variant `tags` adds www's topic filter row above the cards (filter.js): a button per topic on
// at least 3 cards with its count, one active at a time, kept in the address (?topic=),
// announced politely; the show-more button then pages within the filtered cards
function addListControls(block, ul) {
  const cards = [...ul.children];
  const tagLists = cards.map((li) => [...li.querySelectorAll('.card-tags li')].map((t) => text(t)));
  const tags = block.classList.contains('tags');
  const all = tags ? topicCounts(tagLists).map((x) => x.topic) : [];
  const state = { topic: activeTopic(window.location.search, all), open: false };
  // a button for topics on at least 3 cards (and for a smaller one opened from a shared link)
  const topics = tags ? rowTopics(tagLists, state.topic) : [];
  const more = block.classList.contains('more');
  if (!topics.length && (!more || !showMore(cards.length, false).button)) return;
  ul.id = ul.id || `cards-${Math.random().toString(36).slice(2, 8)}`;
  const t = filterLabels(document.documentElement.lang);

  let button = null;
  let wrap = null;
  if (more) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.setAttribute('aria-controls', ul.id);
    wrap = document.createElement('div');
    wrap.className = 'cards-more';
    wrap.append(button);
  }

  let row = null;
  let status = null;
  if (topics.length) {
    row = document.createElement('div');
    row.className = 'cards-filter';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', t.group);
    [{ topic: null, count: cards.length }, ...topics].forEach(({ topic, count }) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = topic ? t.topic(topic, count) : t.all(count);
      if (topic) b.dataset.topic = topic;
      b.setAttribute('aria-controls', ul.id);
      row.append(b);
    });
    status = document.createElement('p');
    status.className = 'cards-filter-status';
    status.setAttribute('aria-live', 'polite');
  }

  const render = () => {
    const keep = new Set(matching(tagLists, state.topic));
    const list = cards.filter((li, i) => keep.has(i));
    const { shown, button: key } = more
      ? showMore(list.length, state.open) : { shown: list.length, button: null };
    cards.forEach((li) => { li.hidden = true; });
    list.forEach((li, i) => { li.hidden = i >= shown; });
    if (button) {
      wrap.hidden = !key;
      if (key) {
        button.setAttribute('aria-expanded', String(state.open));
        const icon = document.createElement('i');
        icon.className = `icon icon-arrow-${state.open ? 'up' : 'down'}`;
        icon.setAttribute('aria-hidden', 'true');
        button.replaceChildren(pageLabel(key), icon);
      }
    }
    if (row) {
      row.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String((b.dataset.topic || null) === state.topic));
      });
    }
    return list.length;
  };

  if (button) {
    button.addEventListener('click', () => { state.open = !state.open; render(); });
  }
  if (row) {
    row.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !row.contains(b)) return;
      state.topic = b.dataset.topic || null;
      state.open = false;
      const n = render();
      window.history.replaceState(window.history.state, '', filterHref(window.location.href, state.topic));
      status.textContent = t.status(n, state.topic);
    });
    block.prepend(row, status);
  }
  render();
  if (wrap) block.append(wrap);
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
  addListControls(block, ul);
}
