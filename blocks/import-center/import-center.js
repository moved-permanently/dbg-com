import {
  FEEDS, HOST, PAGE, isImportHost, defaultMonth, timeline, seconds, runRows,
  runImport, loadRuns, loadSample,
} from './import-core.js';

/*
 * import-center — feed items become published Edge Delivery pages (POST /api/import/{feed},
 * docs/api/README.md "Feed import"). Two panels (announcement, monthly figures) show their demo
 * item in an editable text area with "Import and publish"; while it runs a timer counts up, then
 * the timed steps, the total and a link to the new page appear. Below: recent imports.
 * Authored content in the block (any rows) is shown under the panels.
 * The import needs the sign-in cookie of the status pages, which exists only on HOST: everywhere
 * else (aem.page previews, localhost) the block shows a note with the link instead of the buttons.
 * decorate(block, { fetchFn, hostname }) takes stubs for the browser check.
 */

const PANELS = {
  eqs: {
    title: 'Announcement (EQS)',
    text: 'An issuer announcement as JSON, the way an EQS news feed delivers it. Edit it or import it as it is.',
    field: 'Feed item (JSON)',
  },
  figures: {
    title: 'Monthly figures',
    text: 'Monthly business figures as CSV (section, label, current, previous), for the month below.',
    field: 'Feed item (CSV)',
  },
};

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  });
  children.flat().forEach((c) => {
    if (c !== null && c !== undefined && c !== false) e.append(c);
  });
  return e;
}

const num = (n) => n.toLocaleString('en-GB');
const pageLink = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);

function errorNode(error, purpose = 'to import.') {
  if (error.kind === 'signin') {
    return el('p', { class: 'ic-error', role: 'alert' }, el('a', { href: error.href }, 'Sign in'), ` ${purpose}`);
  }
  return el('p', { class: 'ic-error', role: 'alert' }, error.message);
}

function timelineNode(steps) {
  return el('ol', { class: 'ic-timeline' }, timeline(steps).map((s) => {
    const bar = el('span', { class: 'ic-step-bar', 'aria-hidden': 'true' });
    bar.style.setProperty('--pct', `${Math.max(s.pct, 0.5).toFixed(2)}%`);
    return el(
      'li',
      { class: `ic-step${s.failed ? ' is-failed' : ''}` },
      el('span', { class: 'ic-step-label' }, s.label),
      el('span', { class: 'ic-step-track' }, bar),
      el('span', { class: 'ic-step-ms' }, `${num(s.ms)} ms${s.status ? ` · ${s.status}` : ''}`),
    );
  }));
}

function buildPanel(feed, live, deps, onImported) {
  const p = PANELS[feed];
  const id = `ic-${feed}-${Math.random().toString(36).slice(2, 7)}`;
  const section = el(
    'section',
    { class: `ic-panel ic-panel-${feed}`, 'aria-labelledby': `${id}-h` },
    el('h2', { id: `${id}-h` }, p.title),
    el('p', { class: 'ic-panel-text' }, p.text),
  );
  if (!live) return section;

  const area = el('textarea', {
    id, class: 'ic-item', rows: feed === 'eqs' ? 16 : 12, spellcheck: 'false', wrap: 'off', 'aria-describedby': `${id}-err`,
  });
  area.value = '';
  area.placeholder = 'Loading the demo item …';
  const fieldError = el('p', {
    class: 'ic-field-error', id: `${id}-err`, role: 'alert', hidden: true,
  });
  const month = feed === 'figures'
    ? el('input', {
      type: 'month', id: `${id}-month`, class: 'ic-month', value: defaultMonth(), required: true,
    })
    : null;
  const button = el('button', { type: 'button', class: 'button primary ic-run' }, 'Import and publish');
  const timer = el('span', { class: 'ic-timer', 'aria-live': 'polite' });
  const outcome = el('div', { class: 'ic-outcome', 'aria-live': 'polite' });
  section.append(...[
    el('label', { for: id, class: 'ic-label' }, p.field),
    area,
    fieldError,
    month ? el('label', { for: `${id}-month`, class: 'ic-label ic-month-label' }, 'Month') : null,
    month,
    el('div', { class: 'ic-actions' }, button, timer),
    outcome,
  ].filter(Boolean));

  loadSample(feed, deps).then((s) => {
    area.placeholder = '';
    if (s.error) outcome.replaceChildren(errorNode(s.error));
    else if (!area.value) area.value = s.body;
  });

  button.addEventListener('click', async () => {
    fieldError.hidden = true;
    area.removeAttribute('aria-invalid');
    outcome.replaceChildren();
    button.disabled = true;
    area.readOnly = true;
    const start = performance.now();
    const tick = () => { timer.textContent = `Importing … ${seconds(performance.now() - start)}`; };
    tick();
    const interval = setInterval(tick, 100);
    const r = await runImport(feed, area.value, { month: month?.value, ...deps });
    clearInterval(interval);
    timer.textContent = '';
    button.disabled = false;
    area.readOnly = false;
    if (r.error?.kind === 'input') {
      fieldError.textContent = r.error.message;
      fieldError.hidden = false;
      area.setAttribute('aria-invalid', 'true');
    } else if (r.error) {
      outcome.append(errorNode(r.error));
    }
    if (r.result) {
      outcome.append(timelineNode(r.result.steps));
      const total = el('p', { class: 'ic-result' }, `${r.ok ? 'Published' : 'Stopped'} after ${seconds(r.result.totalMs)}`);
      if (r.ok && r.result.url) total.append(': ', pageLink(r.result.url, r.result.title || r.result.url));
      outcome.append(total);
    }
    onImported();
  });
  return section;
}

function buildRuns(deps) {
  const status = el('p', { class: 'ic-runs-status', 'aria-live': 'polite' }, 'Loading …');
  const tbody = el('tbody');
  const table = el(
    'table',
    { class: 'ic-runs-table' },
    el('thead', {}, el('tr', {}, ['Time', 'Feed', 'Title', 'Total', 'OK', 'By'].map((h) => el('th', { scope: 'col' }, h)))),
    tbody,
  );
  const section = el(
    'section',
    { class: 'ic-runs' },
    el('h2', {}, 'Recent imports'),
    status,
    el('div', { class: 'ic-table-wrap', tabindex: '0', 'aria-label': 'Recent imports' }, table),
  );
  const refresh = async () => {
    const r = await loadRuns(deps);
    if (r.error) {
      status.replaceChildren(errorNode(r.error, 'to see recent imports.'));
      return;
    }
    const rows = runRows(r.items);
    const count = rows.length === 1 ? 'The last import.' : `The last ${rows.length} imports, newest first.`;
    status.textContent = rows.length ? count : 'No imports yet.';
    tbody.replaceChildren(...rows.map((row) => el(
      'tr',
      { class: row.ok ? 'is-ok' : 'is-failed' },
      el('td', { class: 'ic-time' }, row.time),
      el('td', {}, row.feed),
      el('td', { class: 'ic-title' }, pageLink(row.href, row.title)),
      el('td', { class: 'ic-total' }, row.total),
      el('td', { class: 'ic-ok' }, el('span', { 'aria-label': row.ok ? 'ok' : 'failed', title: row.ok ? 'ok' : 'failed' }, row.ok ? '✓' : '✗')),
      el('td', { class: 'ic-by' }, row.by),
    )));
  };
  return { section, refresh };
}

export default async function decorate(block, options = {}) {
  const { fetchFn, hostname = window.location.hostname } = options;
  const deps = fetchFn ? { fetchFn } : {};
  const live = isImportHost(hostname);
  const about = el('div', { class: 'ic-about' });
  [...block.children].forEach((row) => {
    [...row.children].forEach((cell) => about.append(...cell.childNodes));
  });
  const runs = live ? buildRuns(deps) : null;
  const refresh = () => runs?.refresh();
  const note = live ? null : el(
    'p',
    { class: 'ic-note' },
    'Imports run on the showcase host behind the Adobe sign-in, the only place where the sign-in cookie they need exists: ',
    el('a', { href: `https://${HOST}${PAGE}` }, `${HOST}${PAGE}`),
    '. This preview shows the feeds without the import buttons.',
  );
  block.replaceChildren(...[
    note,
    el('div', { class: 'ic-panels' }, Object.keys(FEEDS).map((feed) => buildPanel(feed, live, deps, refresh))),
    about.childNodes.length ? about : null,
    runs?.section,
  ].filter(Boolean));
  refresh();
}
