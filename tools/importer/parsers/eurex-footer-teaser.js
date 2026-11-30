/* eslint-disable */
/* global WebImporter */
/** .dbx-footer-teaser (newsletter / event band at the end of each page) -> teaser (shapes): copy only */
import {
  block, cta, heading, hr, frag, p, txt,
} from './eurex-utils.js';

export default function parse(element, { document }) {
  const cell = document.createElement('div');
  const tag = element.querySelector('.dbx-tagline__text');
  if (tag && txt(tag)) cell.append(p(document, txt(tag)));
  const h = element.querySelector('h2, .dbx-card__heading');
  if (h) cell.append(heading(document, 2, txt(h)));
  const short = element.querySelector('.dbx-card__short-text');
  if (short && txt(short)) cell.append(p(document, txt(short)));
  element.querySelectorAll('a.dbx-link--cta-btn').forEach((a) => cell.append(cta(document, a)));
  element.replaceWith(frag(document, [hr(document), block(document, 'Teaser (shapes)', [[cell]])]));
}
