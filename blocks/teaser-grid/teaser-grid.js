/**
 * Teaser grid (source teaser-content teaserStandard / contact-block / teaser-media cards in
 * grid3Col / grid4Col / grid6Col items): a row of cards.
 *
 * Authored: one row per card; an optional image cell, then a content cell (heading, text,
 * lists, links, a bold CTA link). Cells are classified by content, not position; every
 * authored element is MOVED into the card (EW1).
 * @variants block: cols-4 | cols-3 | cols-2 (grid width, default cols-4); contact (grey box)
 */
import { addLinkContext } from '../../scripts/link-context.js';
import { carousel } from './carousel.js';
import { albumBands } from './bands.js';

/**
 * variant `person` (added by cluster-static): tag the contact lines of a person card so CSS can
 * draw the source's phone / mail / LinkedIn glyphs; the line right after the name that is none
 * of these is the department.
 * @param {Element} body the card body
 */
function markPerson(body) {
  let afterName = false;
  let titleBlock = false; // the name and its department lines so far
  [...body.children].forEach((el) => {
    if (/^H[2-4]$/.test(el.tagName)) { afterName = true; titleBlock = true; return; }
    if (el.tagName !== 'P') { afterName = false; titleBlock = false; return; }
    const a = el.querySelector('a[href]');
    const txt = el.textContent.trim();
    let kind = '';
    if (a && /^mailto:/i.test(a.getAttribute('href'))) kind = 'mail';
    else if (a && /linkedin\.com/i.test(a.href)) kind = 'social';
    else if (!a && /^\+?[\d\s()/-]{6,}$/.test(txt)) kind = 'phone';
    if (kind) el.classList.add('person-icon', `person-${kind}`);
    else if (afterName && !a) el.classList.add('person-dept');
    // the first line after the name block gets the 20 px gap (CSS person-first-line)
    if (titleBlock && !el.classList.contains('person-dept')) el.classList.add('person-first-line');
    titleBlock = titleBlock && el.classList.contains('person-dept');
    afterName = afterName && !kind && !a;
  });
}

/**
 * variant media: the album's band (./bands.js) on its section and on its header section before
 * it (media-album-white / -grey); media-album-follows on the header of an album right after
 * another, media-album-followed on the section of an album another one comes right after
 * @param {Element} block the album block
 */
function markAlbum(block) {
  const section = block.closest('.section');
  const main = section && section.parentElement;
  if (!main) return;
  const sections = [...main.children].filter((s) => s.classList.contains('section'));
  const kinds = sections.map((s) => (s.querySelector('.teaser-grid.media') ? 'album' : 'other'));
  const i = sections.indexOf(section);
  const band = albumBands(kinds)[i];
  if (!band) return;
  const header = kinds[i - 1] === 'other' ? sections[i - 1] : null;
  [header, section].forEach((s) => s && s.classList.add(`media-album-${band.band}`));
  if (band.follows && header) header.classList.add('media-album-follows');
  if (band.followed) section.classList.add('media-album-followed');
}

export default function decorate(block) {
  const cards = [...block.children].map((row) => {
    const card = document.createElement('div');
    card.className = 'teaser-grid-card';
    const media = document.createElement('div');
    media.className = 'teaser-grid-media';
    const body = document.createElement('div');
    body.className = 'teaser-grid-body';
    [...row.children].forEach((cell) => {
      const pic = cell.querySelector('picture, img');
      const onlyMedia = pic && !cell.textContent.trim();
      const target = onlyMedia ? media : body;
      if (cell.children.length) target.append(...cell.children);
      else if (cell.textContent.trim()) {
        // HARNESS-ONLY fallback (EW5): bare text wrapped by moving its nodes
        const p = document.createElement('p');
        p.append(...cell.childNodes);
        target.append(p);
      }
    });
    if (media.children.length) card.append(media);
    card.append(body);
    if (block.classList.contains('person')) markPerson(body);
    // a "Read more" button names no target: the card's heading as hidden context (order 70)
    const heading = body.querySelector('h1, h2, h3, h4, h5, h6')?.textContent;
    body.querySelectorAll('a').forEach((a) => addLinkContext(a, heading));
    return card;
  });
  block.replaceChildren(...cards);
  if (block.classList.contains('media')) markAlbum(block);
  // variant carousel: a media library album, three cards in view from 769 px (./carousel.js)
  if (block.classList.contains('carousel')) carousel(block);
}
