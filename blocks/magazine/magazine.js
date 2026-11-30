/**
 * magazine — card row of related explainers (source .dbg-main-after-section .magazine-item):
 * image, blue bold title, teaser text, arrow; the whole card links to the article.
 *
 * Authored: one row per card — image cell, then a cell with the title as a linked paragraph
 * (the source title is not a heading) and the teaser paragraph(s):
 *   | <img alt="DAX"> | <p><a href="/dbg-de/…/explainer-dax">DAX-Index – …</a></p><p>…</p> |
 * Card-as-link (EW6): the title link's href is read, the anchor is unwrapped (its text stays in
 * the title paragraph) and the card itself becomes the link; every authored node is MOVED (EW1).
 * The arrow is a CSS glyph. Re-entrant (EW9).
 */
export default function decorate(block) {
  if (block.querySelector(':scope > ul.magazine-list')) return;
  const ul = document.createElement('ul');
  ul.className = 'magazine-list';
  [...block.children].forEach((row) => {
    const pic = row.querySelector('picture') || row.querySelector('img');
    const a = row.querySelector('a[href]');
    const heading = row.querySelector('h1, h2, h3, h4, h5, h6') || (a && a.closest('p'));
    const card = document.createElement(a ? 'a' : 'div');
    card.className = 'magazine-item';
    if (a) {
      card.href = a.href;
      a.replaceWith(...a.childNodes);
    }
    const media = document.createElement('div');
    media.className = 'magazine-item-image';
    if (pic) media.append(pic);
    const body = document.createElement('div');
    body.className = 'magazine-item-content';
    if (heading) {
      const title = document.createElement('div');
      title.className = 'magazine-item-title';
      title.append(heading);
      body.append(title);
    }
    const text = document.createElement('div');
    text.className = 'magazine-item-text';
    row.querySelectorAll('p, ul, ol').forEach((n) => {
      if (n !== heading && !n.querySelector('picture, img')) text.append(n);
    });
    body.append(text);
    const arrow = document.createElement('i');
    arrow.className = 'icon icon-arrow-right';
    card.append(media, body, arrow);
    const li = document.createElement('li');
    li.append(card);
    ul.append(li);
  });
  block.replaceChildren(ul);
}
