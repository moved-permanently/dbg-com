import { fetchApi } from '../../scripts/api.js';
import {
  pollWhileVisible, renderError, renderSource, pageLang, el,
} from '../../scripts/market.js';
import { serviceStatusView, statusText } from './view.js';

/*
 * service-status (order 144): www's Service Status (Reports, Systems, Interfaces) from
 * /api/service-status, as www shows it: the legend, a tab per part, the notes, each section's
 * heading and its accordions (a system group, a system or an interface with its status square)
 * with their tables. No authored rows; the page language picks www's German or English data.
 * Refreshes every 5 minutes while the tab is visible; on an error the last data stays.
 * Pure parts: ./view.js.
 */

const NEXT = ['ArrowRight', 'ArrowDown'];
const PREVIOUS = ['ArrowLeft', 'ArrowUp'];

function square(status, lang) {
  const s = el('span', `service-status-square ${status || 'none'}`);
  const word = statusText(status, lang);
  if (word) {
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', word);
    s.title = word;
  }
  return s;
}

function table(group, lang) {
  const wrap = el('div', 'service-status-table');
  const t = document.createElement('table');
  if (group.columns.length) {
    const head = document.createElement('thead');
    const tr = document.createElement('tr');
    group.columns.forEach((c) => {
      const th = el('th', '', c);
      th.scope = 'col';
      tr.append(th);
    });
    head.append(tr);
    t.append(head);
  }
  const body = document.createElement('tbody');
  group.rows.forEach((row) => {
    const tr = document.createElement('tr');
    row.cells.forEach((cell, i) => {
      const td = el('td', i === 0 && row.status ? 'service-status-name' : '');
      if (i === 0 && row.status) td.append(square(row.status, lang));
      td.append(document.createTextNode(cell));
      tr.append(td);
    });
    body.append(tr);
  });
  t.append(body);
  wrap.append(t);
  // wide tables scroll sideways in their own box, reachable by keyboard
  wrap.tabIndex = 0;
  return wrap;
}

function groupNode(group, lang) {
  if (!group.title) return table(group, lang);
  const details = el('details', 'service-status-group');
  const summary = el('summary');
  if (group.status) summary.append(square(group.status, lang));
  summary.append(document.createTextNode(group.title));
  details.append(summary);
  if (group.message) details.append(el('p', 'service-status-message', group.message));
  if (group.rows.length) details.append(table(group, lang));
  return details;
}

function panel(tab, lang) {
  const node = el('div', 'service-status-panel');
  if (tab.error) {
    node.append(el('p', 'service-status-message', tab.error));
    return node;
  }
  tab.notes.forEach((n) => node.append(el('p', 'service-status-note', n)));
  tab.sections.forEach((s) => {
    if (s.heading) node.append(el('h3', '', s.heading));
    s.groups.forEach((g) => node.append(groupNode(g, lang)));
  });
  return node;
}

export default function decorate(block) {
  const lang = pageLang();
  block.textContent = '';
  const legend = el('dl', 'service-status-legend');
  const tablist = el('div', 'service-status-tabs');
  tablist.setAttribute('role', 'tablist');
  const panels = el('div', 'service-status-panels');
  block.append(legend, tablist, panels, el('p', 'data-source'));
  let selected = 0;
  let hasData = false;

  function render(body) {
    const view = serviceStatusView(body, lang);
    legend.replaceChildren(...view.legend.flatMap((l) => {
      const dt = el('dt');
      dt.append(square(l.status, lang));
      return [dt, el('dd', '', l.label)];
    }));
    selected = Math.min(selected, Math.max(0, view.tabs.length - 1));
    const buttons = view.tabs.map((t, i) => {
      const b = el('button', 'service-status-tab', t.name);
      b.type = 'button';
      b.id = `service-status-tab-${t.id}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', `service-status-panel-${t.id}`);
      b.setAttribute('aria-selected', String(i === selected));
      b.tabIndex = i === selected ? 0 : -1;
      return b;
    });
    const nodes = view.tabs.map((t, i) => {
      const p = panel(t, lang);
      p.id = `service-status-panel-${t.id}`;
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', `service-status-tab-${t.id}`);
      p.hidden = i !== selected;
      return p;
    });
    const show = (i, focus = false) => {
      selected = i;
      buttons.forEach((b, j) => {
        b.setAttribute('aria-selected', String(j === i));
        b.tabIndex = j === i ? 0 : -1;
      });
      nodes.forEach((p, j) => { p.hidden = j !== i; });
      if (focus) buttons[i].focus();
    };
    buttons.forEach((b, i) => {
      b.addEventListener('click', () => show(i));
      b.addEventListener('keydown', (e) => {
        const n = buttons.length;
        let to = null;
        if (NEXT.includes(e.key)) to = (i + 1) % n;
        else if (PREVIOUS.includes(e.key)) to = (i - 1 + n) % n;
        else if (e.key === 'Home') to = 0;
        else if (e.key === 'End') to = n - 1;
        if (to === null) return;
        e.preventDefault();
        show(to, true);
      });
    });
    tablist.replaceChildren(...buttons);
    panels.replaceChildren(...nodes);
  }

  async function load() {
    try {
      const body = await fetchApi(`/api/service-status?lang=${lang.startsWith('de') ? 'de' : 'en'}`);
      render(body);
      hasData = true;
      renderError(block, null);
      renderSource(block, body.meta, lang);
    } catch (e) {
      renderError(block, e, lang, hasData);
    }
  }

  load();
  pollWhileVisible(load, 5 * 60000);
}
