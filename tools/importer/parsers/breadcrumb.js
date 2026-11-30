/* eslint-disable */
/* global WebImporter */
/* breadcrumb: www .breadcrumb (pe06) -> one cell with a list of the trail links */
export default function parse(element, { document }) {
  const ul = document.createElement('ul');
  element.querySelectorAll('li[data-js-breadcrumb-element] a, .breadcrumb-brick__item:not([data-js-breadcrumb-dots]) a').forEach((a) => {
    if ([...ul.querySelectorAll('a')].some((x) => x.getAttribute('href') === a.getAttribute('href'))) return;
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = a.getAttribute('href');
    link.textContent = a.textContent.replace(/\s+/g, ' ').trim();
    li.append(link);
    ul.append(li);
  });
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'breadcrumb', cells: [[ul]] }));
}
