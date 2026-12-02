/*
 * image-map — a picture with links on parts of it (order 143: www's image map on Our Story / Was
 * wir tun: eleven circles on the overview drawing lead to the topic pages).
 *
 * Authoring rows:
 *   row 1: the picture | its own size in pixels, e.g. "1532 x 1200" (the areas' unit; when empty,
 *          the picture's natural size)
 *   rows 2…: the link (its text names the target) | the area: "circle x,y,r" or "rect x1,y1,x2,y2"
 * Each area becomes a link laid over the picture in percent of its size, so it scales with it; the
 * link text stays for assistive technology, the focus and hover ring show the area.
 */
import { areaBox, parseArea, parseBase } from './geometry.js';

function place(link, box) {
  link.style.left = `${box.left}%`;
  link.style.top = `${box.top}%`;
  link.style.width = `${box.width}%`;
  link.style.height = `${box.height}%`;
  link.classList.toggle('image-map-round', box.round);
}

export default function decorate(block) {
  const [head, ...rows] = [...block.children];
  const picture = head?.querySelector('picture, img');
  if (!picture) return;
  const figure = document.createElement('div');
  figure.className = 'image-map-figure';
  figure.append(picture.closest('picture') || picture);
  const base = parseBase(head.children[1]?.textContent);
  const areas = rows.map((row) => {
    const a = row.querySelector('a[href]');
    const area = parseArea(row.children[1]?.textContent);
    if (!a || !area) return null;
    const link = document.createElement('a');
    link.className = 'image-map-area';
    link.href = a.getAttribute('href');
    const label = document.createElement('span');
    label.className = 'image-map-label';
    label.textContent = a.textContent.trim();
    link.append(label);
    figure.append(link);
    return { link, area };
  }).filter(Boolean);
  const lay = (size) => areas.forEach(({ link, area }) => {
    const box = areaBox(area, size);
    if (box) place(link, box);
  });
  const img = figure.querySelector('img');
  if (base) lay(base);
  else if (img) {
    const natural = () => lay({ width: img.naturalWidth, height: img.naturalHeight });
    if (img.complete && img.naturalWidth) natural(); else img.addEventListener('load', natural, { once: true });
  }
  block.replaceChildren(figure);
}
