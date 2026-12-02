/* eslint-disable */
/* global WebImporter */
/**
 * A dbx row of in-page tabs (8 of 12 columns) and a link list (4 of 12): home's Prices tabs
 * beside Products. The tabs as eurex-tabs (heading, Tabs (panels), one section per panel); the
 * link list joins the tabs' section with Section Metadata `style | side-by-side`, so the tabs
 * (with the panels they take in) and the list sit next to each other as on www.eurex.com
 * (styles/eurex.css; stacked below 900 px); a list that comes first on www stays first (aside-left).
 * Without both parts the row is left to eurex-tabs.
 */
import { block, linkList, sideBySideStyle } from './eurex-utils.js';
import tabsParser from './eurex-tabs.js';

export default function parse(element, { document, params }) {
  const cols = [...element.children];
  const tabsCol = cols.find((c) => c.querySelector('.dbx-tabs'));
  const asideCol = cols.find((c) => c !== tabsCol && c.querySelector('aside.dbx-linklist'));
  if (!tabsCol || !asideCol) return;
  const aside = linkList(document, asideCol.querySelector('aside.dbx-linklist'));
  const holder = document.createElement('div');
  const tabs = tabsCol.querySelector('.dbx-tabs');
  const prev = tabs.previousElementSibling;
  if (prev && prev.matches('h2.dbx-tabs__heading')) holder.append(prev);
  holder.append(tabs);
  tabsParser(tabs, { document, params });
  // eurex-tabs: hr, heading?, Tabs (panels), then hr + panel per tab: the list and the section
  // style follow the tabs block, before the first panel's section break
  const tabsBlock = [...holder.querySelectorAll('table')]
    .find((t) => /^tabs/i.test((t.querySelector('th, td') || {}).textContent?.trim() || ''));
  if (!tabsBlock) { element.replaceWith(...holder.childNodes); return; }
  // www's German home has the list first (left; first on phones): it goes before the tabs' heading,
  // inside the same section
  const asideFirst = cols.indexOf(asideCol) < cols.indexOf(tabsCol);
  const meta = block(document, 'Section Metadata', [['style', sideBySideStyle(asideFirst)]]);
  if (asideFirst) {
    const head = tabsBlock.previousElementSibling;
    (head && /^H[1-6]$/.test(head.tagName) ? head : tabsBlock).before(aside);
    tabsBlock.after(meta);
  } else {
    // rendered after the tab panels (the tabs take them in): its heading is no parent of theirs
    aside.setAttribute('data-outline-skip', '');
    tabsBlock.after(aside, meta);
  }
  element.replaceWith(...holder.childNodes);
}
