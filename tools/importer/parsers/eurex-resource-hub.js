/* eslint-disable */
/* global WebImporter */
/**
 * .resource-hub-collection (FX "Resource Hub": tab bar with icons, one link list per tab) ->
 * the heading, then tabs (panels) with one section per tab, as on the source. A panel's
 * entries become a list of links; downloads keep their date and type after the link (the
 * source's "Page" tagline on plain page links is left out); the Contacts panel becomes contact
 * cards. Other panel content stays as default content.
 * The block is Tabs (panels, vertical, hub): the labels in a column beside the panel, in www's
 * navy band (styles/eurex.css); each entry's type or date leads it as <em> (www's green line).
 */
import {
  block, convertInner, frag, heading, hr, link, p, txt,
} from './eurex-utils.js';

export default function parse(element, { document, params }) {
  const labels = [...element.querySelectorAll('.tab-nav .tab-button, .tab-nav-item')]
    .filter((b) => !b.parentElement.closest('.tab-button'))
    .map(txt).filter(Boolean);
  const uniq = labels.filter((l, i) => labels.indexOf(l) === i);
  const panels = [...element.querySelectorAll('.tab-panels > .tab-panel')];
  if (!uniq.length || uniq.length !== panels.length) return;
  const title = txt(element.querySelector('.resource-hub-collection-title, h2'));
  const out = [hr(document)];
  if (title) out.push(heading(document, 2, title));
  out.push(block(document, 'Tabs (panels, vertical, hub)', uniq.map((l) => [l])));
  panels.forEach((panel) => {
    out.push(hr(document));
    const people = [...panel.querySelectorAll('.resource-hub-page-element.grid-element')];
    if (people.length) {
      // contacts: one contact card per person (name, role, phone, email)
      out.push(block(document, 'Teaser-grid (cols-4, contact)', people.map((en) => {
        const cell = document.createElement('div');
        const name = document.createElement('strong');
        name.textContent = txt(en.querySelector('h3, h4'));
        cell.append(p(document, name));
        en.querySelectorAll(':scope > p').forEach((x) => { if (txt(x)) cell.append(p(document, txt(x))); });
        en.querySelectorAll('a[href^="tel:"], a[href^="mailto:"]').forEach((a) => cell.append(p(document, link(document, a.getAttribute('href'), txt(a)))));
        return [cell];
      })));
      return;
    }
    const entries = [...panel.querySelectorAll('.resource-hub-page-element')];
    if (entries.length) {
      const ul = document.createElement('ul');
      entries.forEach((en) => {
        const a = en.querySelector('a.rh-page-element-title') || [...en.querySelectorAll('a')].find((x) => txt(x));
        if (!a) return;
        const li = document.createElement('li');
        const href = a.getAttribute('href');
        const tags = [...en.querySelectorAll('.search-result-date, .search-result-tagline')]
          .map(txt).filter((t) => t && t !== 'Page');
        if (tags.length) {
          const em = document.createElement('em');
          em.textContent = tags.join(' | ');
          li.append(em, ' ');
        }
        li.append(href ? link(document, href, txt(a)) : txt(a)); // the source leaves some news links empty
        ul.append(li);
      });
      out.push(ul);
    } else {
      convertInner(document, panel, { asOf: params.pricesAsOf });
      out.push(panel);
    }
  });
  out.push(hr(document));
  element.replaceWith(frag(document, out));
}
