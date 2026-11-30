/* eslint-disable */
/* global WebImporter */
/** .tabs-for-deeper-level-outer-container -> sub-navigation: ul > li > (p > a parent) + ul > li > a */
import { block, link, p, txt } from './eurex-utils.js';

export default function parse(element, { document }) {
  const parent = element.querySelector('a.parent-link');
  const ul = document.createElement('ul');
  const top = document.createElement('li');
  if (parent) top.append(p(document, link(document, parent.getAttribute('href'), txt(parent))));
  const sub = document.createElement('ul');
  element.querySelectorAll('.tabs-for-deeper-level-child-container a').forEach((a) => {
    const li = document.createElement('li');
    li.append(link(document, a.getAttribute('href'), txt(a)));
    sub.append(li);
  });
  top.append(sub);
  ul.append(top);
  element.replaceWith(block(document, 'Sub-navigation', [[ul]]));
}
