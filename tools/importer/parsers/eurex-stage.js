/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-stage-module -> stage (0): one slide, image | heading (highlight lines as <em>) + text + CTA | "white left".
 * www's full-size stage (770 px: the home page and Markets) gets `large`; the small stage
 * (.dbx-stage-module--small, 549 px, every other page) is the Eurex default (styles/eurex.css).
 */
import { block, bgImage, cta, p, txt } from './eurex-utils.js';

export default function parse(element, { document }) {
  const img = element.querySelector('img') || bgImage(document, element);
  const hasOtherH1 = [...document.querySelectorAll('h1')].some((h) => !element.contains(h));
  const h = document.createElement(hasOtherH1 ? 'h2' : 'h1');
  const parts = [...element.querySelectorAll('.dbx-stage-module__heading, .dbx-stage-module__highlight')];
  parts.forEach((s, i) => {
    if (i) h.append(document.createElement('br'));
    if (s.classList.contains('dbx-stage-module__highlight')) {
      const em = document.createElement('em');
      em.textContent = txt(s);
      h.append(em);
    } else h.append(txt(s));
  });
  const copy = document.createElement('div');
  if (parts.length) copy.append(h);
  const sub = element.querySelector('.dbx-stage-module__subtitle');
  if (sub && txt(sub)) copy.append(p(document, txt(sub)));
  element.querySelectorAll('a.dbx-stage-module__btn, .dbx-stage-module__text a').forEach((a) => copy.append(cta(document, a)));
  const name = element.matches('.dbx-stage-module--small') ? 'Stage (0)' : 'Stage (0, large)';
  element.replaceWith(block(document, name, [[img || '', copy, 'white left']]));
}
