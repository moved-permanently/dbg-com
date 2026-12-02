/**
 * values-brands — half/half band: "Unsere Werte" list on light blue, "Unsere Marken" logo
 * grid on white (source values + brands teaser).
 *
 * Authoring rows (classified by content; a heading row opens the next half):
 *   heading row: the half's title (h2)
 *   value rows:  cell 1 = icon <picture>, cell 2 = the value name paragraph + its text
 *   logo rows:   a list of brands, each item = logo image + link (the link text is the
 *                brand name, kept for screen readers; the logo is the visible link)
 *   more rows:   a lone link paragraph ("MEHR")
 */

import { addLinkContext } from '../../scripts/link-context.js';

const text = (el) => (el ? el.textContent.trim() : '');

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

function buildBrandList(list) {
  // the authored list is the editable unit: it moves as is, its items are arranged in place
  list.classList.add('brand-grid');
  [...list.children].forEach((li) => {
    const a = li.querySelector('a[href]');
    const pic = li.querySelector('picture') || li.querySelector('img');
    if (!a) return;
    const label = document.createElement('span');
    label.className = 'brand-name';
    label.append(...a.childNodes);
    a.append(label);
    if (pic) a.prepend(pic.closest('picture') || pic);
    a.setAttribute('aria-label', text(label));
    // named by aria-label: the logo's alt (the same name) would be read twice (order 133, axe
    // image-redundant-alt), so the picture is decorative
    a.querySelectorAll('img').forEach((img) => img.setAttribute('alt', ''));
    [...li.childNodes].forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE && !n.textContent.trim()) n.remove();
    });
  });
  return list;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .slot')) return;
  const slots = [];
  let current = null;
  let values = null;
  const open = () => {
    current = wrapNode(null, 'inner');
    const slot = wrapNode(current, 'slot');
    slots.push(slot);
    values = null;
  };
  [...block.children].forEach((row) => {
    const heading = row.querySelector('h1, h2, h3, h4, h5, h6');
    const list = row.querySelector('ul, ol');
    const pic = row.querySelector('picture, img');
    if (heading && !pic) {
      open();
      current.append(wrapNode(heading, 'slot-title'));
      return;
    }
    if (!current) open();
    if (list) {
      current.append(buildBrandList(list));
    } else if (pic) {
      if (!values) {
        values = document.createElement('ul');
        values.className = 'values-list';
        current.append(values);
      }
      const li = document.createElement('li');
      li.append(wrapNode(pic.closest('picture') || pic, 'value-icon'));
      const desc = wrapNode(null, 'desc');
      const ps = [...row.querySelectorAll('p')].filter((p) => text(p));
      ps.forEach((p, i) => desc.append(wrapNode(p, i === 0 ? 'name' : 'text')));
      li.append(desc);
      values.append(li);
    } else if (row.querySelector('a[href]')) {
      const a = row.querySelector('a[href]');
      // "MEHR" names no target: the half's title as hidden context (order 67)
      addLinkContext(a, current.querySelector('.slot-title')?.textContent);
      const p = a.closest('p') || a;
      current.append(wrapNode(p, values ? 'more-link values-more' : 'more-link brands-more'));
    }
  });
  if (slots[0]) slots[0].classList.add('slot-blue-1');
  block.replaceChildren(...slots);
}
