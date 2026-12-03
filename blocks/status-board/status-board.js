/**
 * status-board (order 104): GET /api/status as a table: per check the state now (in words), the
 * uptime over 24 hours, p50 and p95 latency and the last failure; the dark-site state below.
 * Since order 145 a line below names the commit the Worker runs (GET /api/version). Refreshes
 * every minute while the tab is visible. No rows to author (the block is empty).
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, pageLang, renderError, renderSource,
} from '../../scripts/market.js';
import { statusView, versionText, STATUS_ROWS } from './status-core.js';

const HEAD = {
  en: ['Check', 'Now', 'Uptime 24 h', 'p50', 'p95', 'Last failure'],
  de: ['Prüfung', 'Jetzt', 'Verfügbarkeit 24 h', 'p50', 'p95', 'Letzte Störung'],
};
const CAPTION = { en: 'Probes of the showcase, every 5 minutes', de: 'Prüfungen der Showcase-Website, alle 5 Minuten' };

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang().startsWith('de') ? 'de' : 'en';
  block.textContent = '';
  // order 175: the height of the filled board is kept until the first answer (no layout shift)
  block.style.setProperty('--status-rows', STATUS_ROWS);
  const summary = el('p', 'status-board-summary');
  summary.setAttribute('role', 'status');
  const table = el('table', 'status-board-table');
  const caption = el('caption', '', CAPTION[lang]);
  const thead = el('thead');
  const headRow = el('tr');
  HEAD[lang].forEach((h) => { const th = el('th', '', h); th.scope = 'col'; headRow.append(th); });
  thead.append(headRow);
  const tbody = el('tbody');
  table.append(caption, thead, tbody);
  const wrap = el('div', 'status-board-scroll');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', CAPTION[lang]);
  wrap.append(table);
  const dark = el('p', 'status-board-darksite');
  // order 145: the commit the Worker runs, with a link to it
  const version = el('p', 'status-board-version');
  block.append(summary, wrap, dark, version);

  async function load() {
    block.setAttribute('aria-busy', 'true');
    try {
      const body = await fetchApi('/api/status');
      const v = statusView(body, lang);
      tbody.replaceChildren(...v.rows.map((r) => {
        const tr = el('tr', `is-${r.state}`);
        const name = el('th', '', r.name);
        name.scope = 'row';
        const now = el('td', 'status-board-state');
        now.append(el('span', `status-board-badge is-${r.state}`, r.label));
        tr.append(name, now, el('td', 'is-num', r.uptime), el('td', 'is-num', r.p50), el('td', 'is-num', r.p95), el('td', '', r.lastFailure));
        return tr;
      }));
      summary.textContent = v.summary;
      summary.classList.toggle('is-stale', v.stale);
      dark.textContent = v.darksite;
      const running = await fetchApi('/api/version').catch(() => null);
      const text = versionText(running, lang);
      if (running?.commitUrl) {
        const link = el('a', '', text);
        link.href = running.commitUrl;
        version.replaceChildren(link);
      } else version.textContent = text;
      renderSource(block, body.meta, lang);
      renderError(block, null);
    } catch (error) {
      renderError(block, error, lang, tbody.children.length > 0);
    } finally {
      block.removeAttribute('aria-busy');
      block.classList.add('is-loaded');
    }
  }
  load();
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
}
