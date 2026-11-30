/* eslint-disable */
/* global WebImporter */
/* sub-navigation: www .sub-navi--outer (pe13) -> one cell: the section link with a nested list of its pages */
export default function parse(element, { document }) {
  const text = (a) => a.textContent.replace(/\s+/g, ' ').trim();
  const link = (a) => { const l = document.createElement('a'); l.href = a.getAttribute('href'); l.textContent = text(a); return l; };
  const top = element.querySelector('.sub-navi--inner > ul > li > a');
  const items = [...element.querySelectorAll('[data-module="pe13-sub-navi"] > li.navigation-item:not(.main-navigation-item) > a')];
  const outer = document.createElement('ul');
  const li = document.createElement('li');
  if (top) li.append(link(top));
  if (items.length) {
    const inner = document.createElement('ul');
    items.forEach((a) => { const i = document.createElement('li'); i.append(link(a)); inner.append(i); });
    li.append(inner);
  }
  outer.append(li);
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'sub-navigation', cells: [[outer]] }));
}
