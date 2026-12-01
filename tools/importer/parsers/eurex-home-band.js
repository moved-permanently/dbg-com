/* eslint-disable */
/* global WebImporter */
/**
 * .dbx-container-screen (Eurex homepage, under the stage): the navy band with the product
 * search field, then the newsletter card next to the news tabs. One section with Section
 * Metadata `style | aside-first` (styles/eurex.css):
 *   career-search  the search field only: a plain link whose URL is the form action
 *                  (?q= names the input) and whose text is the placeholder
 *   teaser (background)  the newsletter card (same mapping as eurex-card-row)
 *   tabs (panels)  the news tabs; their panels follow as sections, as eurex-tabs writes them
 */
import { block, frag, hr, link, p, txt } from './eurex-utils.js';
import cardRowParser from './eurex-card-row.js';
import tabsParser from './eurex-tabs.js';
import { rewriteHref } from '../transformers/eurex-cleanup.js';

/**
 * the News tab: its list becomes the live feed of the Eurex news with tag Focus (what the tab on
 * www.eurex.com shows: the five newest Focus articles), so it does not freeze at import; the
 * other tabs keep their lists. nodes: the tabs block, then one section per panel (hr between).
 */
function liveNews(document, nodes) {
  const tabs = nodes.find((n) => n.nodeType === 1 && n.tagName === 'TABLE');
  if (!tabs) return;
  const labels = [...tabs.querySelectorAll('tr')].slice(1).map((tr) => txt(tr));
  const index = labels.findIndex((l) => /^news$/i.test(l));
  if (index < 0) return;
  let panel = -1;
  nodes.slice(nodes.indexOf(tabs) + 1).forEach((n) => {
    if (n.nodeType !== 1) return;
    if (n.tagName === 'HR') { panel += 1; return; }
    if (panel !== index) return;
    [n, ...n.querySelectorAll('table')]
      .filter((t) => t.tagName === 'TABLE' && /^news-list$/i.test(txt(t.querySelector('tr'))))
      .forEach((t) => t.replaceWith(block(document, 'News-feed', [['source', 'eurex-news'], ['tag', 'Focus'], ['limit', '5']])));
  });
}

export default function parse(element, ctx) {
  const { document } = ctx;
  const out = [hr(document)];

  const form = element.querySelector('.search-container--product-groups form');
  const input = form && form.querySelector('input');
  if (form && input) {
    const action = rewriteHref(form.getAttribute('action') || '/ex-en/markets/productSearch');
    const name = input.getAttribute('name') || 'q';
    const placeholder = input.getAttribute('placeholder') || 'Search Product | Product ID';
    const a = link(document, `${action}?${name}=`, placeholder);
    a.setAttribute('data-eurex-source', ''); // already rewritten: the cleanup keeps it as it is
    out.push(block(document, 'Career-search', [[p(document, a)]]));
  }

  const card = element.querySelector('.dbx-card');
  if (card) {
    const holder = document.createElement('div');
    const tmp = document.createElement('div');
    tmp.append(card);
    holder.append(tmp);
    cardRowParser(tmp, ctx);
    out.push(holder);
  }

  const tabs = element.querySelector('.dbx-tabs');
  if (tabs) {
    const holder = document.createElement('div');
    holder.append(tabs);
    tabsParser(tabs, ctx);
    // the tabs parser writes a wrapper that opens its own section: keep the tabs in this one,
    // its panels after it
    const wrap = holder.firstElementChild && holder.firstElementChild.tagName === 'DIV' ? holder.firstElementChild : holder;
    const nodes = [...wrap.childNodes];
    while (nodes.length && (nodes[0].nodeType !== 1 || nodes[0].tagName === 'HR')) nodes.shift().remove();
    liveNews(document, nodes);
    const firstBreak = nodes.find((n) => n.nodeType === 1 && n.tagName === 'HR');
    const meta = block(document, 'Section Metadata', [['style', 'aside-first']]);
    if (firstBreak) firstBreak.before(meta); else wrap.append(meta);
    out.push(...wrap.childNodes);
  } else {
    out.push(block(document, 'Section Metadata', [['style', 'aside-first']]));
    out.push(hr(document));
  }
  element.replaceWith(frag(document, out));
}
