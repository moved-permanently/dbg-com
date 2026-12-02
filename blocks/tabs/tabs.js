/**
 * Tab strip (source pe14-tabs, horizontal): the tab labels of a page family.
 *
 * Authored: one row per tab. The current tab is bold text (`<p><strong>Label</strong></p>`),
 * every other tab is a link to its own page (`<p><a href="…">Label</a></p>`) — the source loads
 * those tabs from their URL, so each is a page of its own. The paragraphs are MOVED into the
 * strip (EW1). The current tab's content is the rest of the page: the sections after the
 * strip get `tabs-panel` (the source indents the active panel), up to the engagement band.
 */
import { tabTarget } from './tab-keys.js';

/**
 * variant `panels` (in-page tabs, source pe14 with data-content-id panels; added by
 * cluster-static): every label is a tab button, and the block adopts the next N sections
 * (N = labels) as its panels — each panel is an authored section, so it can hold blocks
 * (tables, lightbox images). The panels are MOVED into the block; a closed panel is
 * hidden="until-found" (its text stays findable, like the source's hidden panels).
 * `vertical`: labels in a column left of the panel from 769 px.
 * @param {Element} block the tabs block
 * @param {Element[]} items the tab buttons
 */
function adoptPanels(block, items) {
  const strip = items[0]?.parentElement;
  const uid = `tabs-${Math.random().toString(36).slice(2, 8)}`;
  const section = block.closest('.section');
  const panels = [];
  let next = section && section.nextElementSibling;
  while (next && panels.length < items.length && !next.querySelector('.teaser, .metadata')) {
    panels.push(next);
    next = next.nextElementSibling;
  }
  const box = document.createElement('div');
  box.className = 'tabs-panels';
  panels.forEach((panel, i) => {
    panel.classList.add('tabs-inpage-panel');
    panel.setAttribute('role', 'tabpanel');
    // each panel named by its tab and the tab pointing at it (order 72)
    panel.id = panel.id || `${uid}-panel-${i}`;
    if (items[i]) {
      items[i].id = items[i].id || `${uid}-tab-${i}`;
      items[i].setAttribute('aria-controls', panel.id);
      panel.setAttribute('aria-labelledby', items[i].id);
    }
    panel.addEventListener('beforematch', () => items[i].click());
    box.append(panel);
  });
  block.append(box);
  const select = (i) => {
    items.forEach((it, j) => {
      it.classList.toggle('active', i === j);
      it.setAttribute('aria-selected', String(i === j));
      // one Tab stop for the strip: the selected tab; the arrow keys reach the others
      it.tabIndex = i === j ? 0 : -1;
    });
    panels.forEach((panel, j) => {
      if (i === j) panel.removeAttribute('hidden');
      else panel.setAttribute('hidden', 'until-found');
    });
  };
  items.forEach((it, i) => it.addEventListener('click', () => select(i)));
  strip?.addEventListener('keydown', (e) => {
    const from = items.indexOf(document.activeElement);
    const to = from < 0 ? null : tabTarget(e.key, from, items.length);
    if (to === null) return;
    e.preventDefault();
    items[to].focus();
    select(to);
  });
  select(Math.max(0, items.findIndex((it) => it.classList.contains('active'))));
}

export default function decorate(block) {
  const inPage = block.classList.contains('panels');
  const strip = document.createElement('div');
  strip.className = 'tabs-strip';
  // a strip of links to other pages is navigation, not a tab list (order 133: links inside
  // role=tab were nested interactive controls, axe); only the in-page panels are tabs
  if (inPage) strip.setAttribute('role', 'tablist');
  [...block.querySelectorAll(':scope > div > div')].forEach((cell) => {
    const p = cell.querySelector('p') || cell;
    const current = !p.querySelector('a') && p.querySelector('strong');
    // the current tab is the source's tab button (pe14 `button.tab-link`): a real <button>
    const item = document.createElement(current || inPage ? 'button' : 'div');
    if (current || inPage) item.type = 'button';
    item.className = 'tabs-item';
    if (inPage) item.setAttribute('role', 'tab');
    if (current) {
      item.classList.add('active');
      if (inPage) item.setAttribute('aria-selected', 'true');
      else item.setAttribute('aria-current', 'page');
    }
    item.append(...(p === cell ? [...cell.childNodes] : [p]));
    strip.append(item);
  });
  block.replaceChildren(strip);
  if (inPage) {
    adoptPanels(block, [...strip.children]);
    return;
  }

  const section = block.closest('.section');
  let next = section && section.nextElementSibling;
  let first = true;
  while (next && !next.querySelector('.teaser, .metadata')) {
    next.classList.add('tabs-panel');
    if (first) next.classList.add('tabs-panel-first');
    first = false;
    next = next.nextElementSibling;
  }
}
