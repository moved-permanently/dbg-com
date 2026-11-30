/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-product-header -> its own section: h1 + columns (facts), one cell per key fact (label, bold value).
 * The Eurex theme draws that section as the navy product band (section:has(.columns.facts));
 * the vendored aem.js has no section metadata, so no style row is authored.
 */
import {
  block, frag, hr, p, txt,
} from './eurex-utils.js';

export default function parse(element, { document }) {
  const h1 = document.createElement('h1');
  h1.textContent = txt(element.querySelector('.dbx-product-header__title, h1'));
  const cells = [...element.querySelectorAll('.dbx-product-header__list-item')].map((li) => {
    const c = document.createElement('div');
    c.append(p(document, txt(li.querySelector('.dbx-product-header__list-item-property'))));
    const s = document.createElement('strong');
    s.textContent = txt(li.querySelector('.dbx-product-header__list-item-value'));
    c.append(p(document, s));
    return c;
  });
  element.replaceWith(frag(document, [
    hr(document), h1, cells.length ? block(document, 'Columns (facts)', [cells]) : null, hr(document),
  ]));
}
