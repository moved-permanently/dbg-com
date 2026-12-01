/* eslint-disable */
/* global WebImporter */
/*
 * search-list: a www search list (m15: media releases, ad-hoc announcements, voting rights
 * notifications, …) whose entries come from a system on www. What it becomes is decided per page
 * (lib/lists.js): the news-feed block, nothing yet (the page keeps its intro), or the entries www
 * shows today as a static list (date, title link).
 */
import { text } from './utils.js';
import { listFor } from '../lib/lists.js';

const WWW = 'https://www.deutsche-boerse.com';

export default function parse(element, { document }) {
  const rule = listFor(document.body.getAttribute('data-dbg-path') || '');
  if (rule.block === 'news-feed') {
    element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'news-feed', variants: rule.variants || [], cells: rule.rows }));
    return;
  }
  if (!rule.block) { element.remove(); return; }
  const ul = document.createElement('ul');
  element.querySelectorAll('.search-result-hit:not(.search-result-item-loading)').forEach((hit) => {
    const a = hit.querySelector('a[href]');
    if (!a) return;
    const li = document.createElement('li');
    const date = text(hit.querySelector('.search-hit-date, .date, time'));
    if (date) li.append(`${date}: `);
    const link = document.createElement('a');
    link.href = new URL(a.getAttribute('href'), WWW).href;
    link.textContent = text(a);
    li.append(link);
    ul.append(li);
  });
  if (ul.children.length) element.replaceWith(ul); else element.remove();
}
