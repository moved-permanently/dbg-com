/* eslint-disable */
/* global WebImporter */
/*
 * tabs (panels): www pe14 in-page tabs -> the strip (one row per tab: the active one bold, the others
 * plain), then one section per panel: its news list (block news-list) and bold links, or its text.
 * The parser emits <hr> between the strip and the panels (each panel is a section of its own).
 */
import { text } from './utils.js';
import { listBlock, ctas } from './news-list.js';
import defaultParse, { flow } from './default.js';
import { isGroupEnd, accordionNodes } from './accordion.js';
import { profileBlock } from './profile.js';
import { furtherBlock } from './further-information.js';
import teaserGridParse from './teaser-grid.js';
import { contactGridBlock } from './contact-grid.js';
import cardsParse from './cards.js';
import { ownItems, activePanel, panelParts as panelModules } from '../lib/tabs.js';
import stageParse from './stage.js';

const CARD = '.dbg-grid-container > div:has(> .teaser-content)';
const CONTACT = '.grid-item:has(> .contact-block.normal-contact)';
const MAGAZINE = '.row-one-slot:has(.magazine-item)';
const TABS = '[data-module="pe14-tabs"]';

/* the parts of an active page-tab panel, each a section: headline, profiles, article text */
function panelParts(panel, document) {
  const parts = [];
  panel.querySelectorAll(panelModules().join(', ')).forEach((el) => {
    if (el.parentElement.closest('.teaserBox.furtherInformation, .furtherInformation-outer-container')) return;
    // a tabs module nested in this panel (Publications: the year tabs) is a tabs block with its own
    // panels; what sits inside it is taken there, not here
    const nest = el.parentElement.closest(TABS);
    if (nest && panel.contains(nest)) return;
    if (el.matches(TABS)) {
      const holder = document.createElement('div');
      const clone = el.cloneNode(true);
      holder.append(clone);
      parse(clone, { document });
      let part = [];
      [...holder.childNodes].forEach((n) => {
        if (n.nodeName === 'HR') { if (part.length) parts.push(part); part = []; } else part.push(n);
      });
      if (part.length) parts.push(part);
      return;
    }
    // a further-information box of a document teaser goes with that teaser (article/flow in default.js);
    // taking it again here doubled it (Regulierung: Handel, Clearing & Daten)
    if (el.matches('.teaserBox.furtherInformation, .furtherInformation-outer-container') && el.closest('.eurex-document-teaser-container')) return;
    if (el.matches('.contact-big-teaser')) { parts.push([profileBlock(el, document)]); return; }
    // a picture slider in the panel (X-Lounge): a stage block, inline as below a page's top (order 140)
    if (el.matches('[data-module="m01-stage"]')) {
      if (el.parentElement.closest('[data-module="m01-stage"]')) return;
      const holder = document.createElement('div');
      const clone = el.cloneNode(true);
      holder.append(clone);
      stageParse(clone, { document });
      if (holder.querySelector('img, table')) parts.push([...holder.childNodes]);
      return;
    }
    // contact tiles (Strategic event formats, Team): a run of them is one contact teaser-grid
    if (el.matches(CONTACT)) {
      if (el.closest('.detailText') || el.previousElementSibling?.matches(CONTACT) || !el.textContent.trim()) return;
      parts.push([contactGridBlock(el, document)]);
      return;
    }
    // a magazine collection (7 Market Technology, T7: the T7 offerings at Xetra, Eurex, EEX): block cards
    if (el.matches(MAGAZINE)) {
      if (el.closest('.detailText') || el.parentElement.closest(MAGAZINE)) return;
      const holder = document.createElement('div');
      const clone = el.cloneNode(true);
      holder.append(clone);
      cardsParse(clone, { document });
      if (holder.textContent.trim()) parts.push([...holder.childNodes]);
      return;
    }
    // teaser cards (Aufsichtsratsmitglieder: "Zusätzliche Mandate"): a run of them is one teaser-grid
    if (el.matches(CARD)) {
      if (el.closest('.teaserBox.embeddedTeaser, .eurex-document-teaser-container, .furtherInformation-outer-container') || el.previousElementSibling?.matches(':has(> .teaser-content)')) return;
      const box = document.createElement('div');
      let n = el;
      while (n?.matches(':has(> .teaser-content)')) { box.append(n.cloneNode(true)); n = n.nextElementSibling; }
      teaserGridParse(box.firstElementChild, { document });
      if (box.textContent.trim()) parts.push([...box.childNodes]);
      return;
    }
    if (el.matches('.teaserBox.furtherInformation, .furtherInformation-outer-container')) { parts.push([furtherBlock(el, document)]); return; }
    // an accordion of the panel (order 168: FWB Marktaufsicht); one inside a document teaser or
    // another taken part goes with it
    if (el.matches('.accordion-navigation-container')) {
      if (el.closest('.eurex-document-teaser-container, .contact-big-teaser, .teaserBox') || el.parentElement.closest('.accordion-navigation-container')) return;
      const nodes = accordionNodes(el.cloneNode(true), document).filter((n) => !isGroupEnd(n));
      if (nodes.length) parts.push(nodes);
      return;
    }
    const holder = document.createElement('div');
    const clone = el.cloneNode(true);
    holder.append(clone);
    defaultParse(clone, { document });
    if (holder.textContent.trim() || holder.querySelector('img, table')) parts.push([...holder.childNodes]);
  });
  return parts;
}

export default function parse(element, { document }) {
  // its own buttons: a tabs module nested in one of its panels keeps its buttons (lib/tabs.js)
  const buttons = ownItems([...element.querySelectorAll('.tabs-inner-container > button.tab-link, .tabs-inner-container > .tab-link')], element);
  // page tabs: each tab is a page of its own (data-tab-url); the strip links them, the active panel
  // is the rest of this page
  if (buttons.some((b) => b.hasAttribute('data-tab-url'))) {
    const strip = buttons.map((b) => {
      const p = document.createElement('p');
      if (b.classList.contains('active')) { const s = document.createElement('strong'); s.textContent = text(b); p.append(s); } else {
        const a = document.createElement('a'); a.href = b.getAttribute('data-tab-url'); a.textContent = text(b); p.append(a);
      }
      return [p];
    });
    const out = [WebImporter.Blocks.createBlock(document, { name: 'tabs', cells: strip })];
    // the module's own active panel, not a nested module's (order 168: the FWB tab pages)
    const panel = activePanel([...element.querySelectorAll('.content-container')], element);
    if (panel) panelParts(panel, document).forEach((nodes) => out.push(document.createElement('hr'), ...nodes));
    element.replaceWith(...out);
    return;
  }
  const rows = buttons.map((b) => {
    const p = document.createElement('p');
    if (b.classList.contains('active')) { const s = document.createElement('strong'); s.textContent = text(b); p.append(s); } else p.textContent = text(b);
    return [p];
  });
  const vertical = element.classList.contains('vertical');
  const out = [WebImporter.Blocks.createBlock(document, { name: 'tabs', variants: vertical ? ['panels', 'vertical'] : ['panels'], cells: rows })];
  const labels = buttons.map((b) => text(b));
  ownItems([...element.querySelectorAll(':scope > .content-container, :scope .content-container')], element).forEach((panel, i) => {
    out.push(document.createElement('hr'));
    // a vertical tab panel starts with its tab label as <h3> (unless its text already does)
    const first = panel.querySelector('h1, h2, h3, h4, p');
    if (vertical && labels[i] && text(first) !== labels[i]) { const h = document.createElement('h3'); h.textContent = labels[i]; out.push(h); }
    const lists = [...panel.querySelectorAll('.outerList')];
    if (lists.length) lists.forEach((l) => out.push(listBlock(l, document)));
    // an accordion in an in-page panel does not end the panel's section
    else out.push(...flow(panel, document).filter((n) => !isGroupEnd(n)));
    out.push(...ctas(panel, document));
  });
  element.replaceWith(...out);
}
