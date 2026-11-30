/* eslint-disable */
/* global WebImporter */
/**
 * Small Eurex components:
 *   newsList   aside.dbx-news-list outside tabs -> news-list (+ "All ..." link)
 *   topline    .dbx-tagline-date (date + source above an article h1) -> topline
 *   accordions .dbx-accordion outside tabs -> one accordion block per item, tables after it
 *   picture    figure.dbx-picture -> the image (caption as paragraph)
 *   linkList   aside.dbx-linklist -> further-information
 */
import {
  accordion, block, frag, linkList as toLinkList, newsList as toNewsList, p, txt,
} from './eurex-utils.js';

export function newsList(element, { document }) {
  element.replaceWith(frag(document, toNewsList(document, element)));
}

export function topline(element, { document }) {
  const top = element.querySelector('.dbx-tagline-date__topline') || element;
  // the importer unwraps <span>s, so the date may be a bare text node of the topline
  const own = [...top.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ');
  const date = [own, ...[...top.querySelectorAll('span, time')].map(txt)].find((t) => /\d{4}/.test(t)) || '';
  const items = [date, txt(top.querySelector('.dbx-tagline-date__items'))].filter(Boolean);
  const cell = document.createElement('div');
  items.forEach((t) => cell.append(p(document, t)));
  top.replaceWith(block(document, 'Topline', [[cell]]));
}

export function accordions(element, { document }) {
  element.replaceWith(frag(document, accordion(document, element)));
}

export function picture(element, { document }) {
  const img = element.querySelector('img');
  const cap = element.querySelector('figcaption');
  element.replaceWith(frag(document, [img, cap && txt(cap) ? p(document, txt(cap)) : null]));
}

export function linkList(element, { document }) {
  element.replaceWith(toLinkList(document, element));
}
