import { countText } from '../../scripts/counts.js';
import {
  HOST, PAGE, isImportHost, timeline, seconds, runRows, loadRuns,
} from './import-core.js';
import {
  PLANS_SHEET_URL, PLANS_REFRESH_MS, planRows, planSummary, fileDateLabel, runPlan, loadPlans,
} from './plans-core.js';
import {
  dropSummary, runDrop, runRetry, keptText,
} from './drop-core.js';
import { resultLinks, NOTHING_PUBLISHED, CACHE_NOTE } from './results-core.js';
import {
  release, loadReleased, releaseOutcome, overrideResult, RESULT_COOKIE, DA_EDIT,
} from './release-core.js';
import pathBrowser from './path-browser.js';
import { pollWhileVisible } from '../../scripts/market.js';

/*
 * import-center — source files become published Edge Delivery pages (docs/api/README.md "Feed
 * import"). First the import plans of the DA sheet /import-plans (refreshed every 30 s while
 * visible) with "Run now" per valid plan, then since order 161 the file drop: a file named
 * HHMMSS_<plan number>_<name>.<ext> goes to that plan's connector, and its timed steps, the total
 * and the pages it changed appear (drop-core.js, results-core.js), and since order 167b "Editorial
 * override" (release-core.js, path-browser.js). Below: recent imports.
 * Authored content in the block (any rows) is shown under these sections.
 * The import needs the sign-in cookie of the status pages, which exists only on HOST: everywhere
 * else (aem.page previews, localhost) the block shows a note with the link instead of the buttons.
 * decorate(block, { fetchFn, hostname }) takes stubs for the browser check.
 */

const NOTHING_WRITTEN = 'Nothing was written: the import checks the whole file before it stores a row.';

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

// counts with the monitor's (English) thousands separator (scripts/counts.js, order 168b)
const num = (n) => countText(n, 'en');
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

/** "See the result": the pages an import changed, or that a test plan publishes nothing */
function resultsNode(result) {
  const links = resultLinks(result);
  if (!links.length) return [el('p', { class: 'ic-index-note' }, NOTHING_PUBLISHED)];
  return [
    el('div', { class: 'ic-results' }, el('h3', {}, 'See the result'), el('ul', {}, links.map((l) => el('li', {}, pageLink(l.href, l.text))))),
    el('p', { class: 'ic-index-note' }, CACHE_NOTE),
  ];
}

function planResult(r, plan) {
  const nodes = [];
  if (r.error) nodes.push(errorNode(r.error, 'to run import plans.'));
  if (r.result?.steps) nodes.push(timelineNode(r.result.steps));
  if (r.result) {
    const s = r.result.summary;
    const text = [planSummary(s), fileDateLabel(s?.fileDate)].filter(Boolean).join(', ');
    let verb = 'Stopped';
    if (r.ok) verb = 'Done';
    else if (!r.error) verb = 'Finished with problems';
    const line = el('p', { class: 'ic-result' }, `${plan}: ${verb} after ${seconds(r.result.totalMs)}${text ? ` · ${text}` : ''}`);
    nodes.push(line);
    if (r.ok) nodes.push(...resultsNode(r.result));
  }
  return nodes;
}

/**
 * the file drop (order 161): drop a file on the zone or choose it; the plan number in its name
 * routes it (POST /api/import/drop); the plan, connector, timed steps and result, or why it was
 * refused (nothing written)
 */
function buildDrop(live, deps, ctx) {
  const id = `ic-drop-${Math.random().toString(36).slice(2, 7)}`;
  const section = el(
    'section',
    { class: 'ic-drop', 'aria-labelledby': `${id}-h` },
    el('h2', { id: `${id}-h` }, 'File drop'),
    el('p', { class: 'ic-panel-text' }, 'Drop a file named HHMMSS_<plan number>_<name>.<ext>, for example 072122_9900_testdaten.csv. The plan number routes it to that plan of the sheet, whose connector reads it (CSV, a ZIP of CSV files, Excel, a PDF kept as it is, or a host print report). One bad row refuses the whole file and nothing is written.'),
    // order 209: names without a plan number route by a plan's file-name pattern
    el('p', { class: 'ic-panel-text' }, 'A file without a plan number in its name, like the Eurex report sr20261209.txt, routes by the file-name pattern of a plan (column "pattern" of the sheet, here sr<YYYYMMDD>.txt for plan 9620), which also gives its business date. A name with a plan number always goes to that plan; a name two patterns match is refused.'),
    el(
      'details',
      { class: 'ic-drop-details' },
      el('summary', {}, 'File sizes, storage and timing'),
      // order 202: stored in R2 and read from there; the sizes and the retention
      el('p', { class: 'ic-panel-text' }, 'Up to 100 MB go in one request; a larger file is sent in parts of 64 MiB. CSV and ZIP files of any size are read in parts; Excel and PDF files up to 10 MB. The file is stored while it is imported: deleted once its import finished ok, otherwise kept 7 days for a retry.'),
      // order 205: the Worker's clock stands still while it only computes
      el('p', { class: 'ic-panel-text' }, 'For a large file the step times and "Done after" are lower bounds: they count the Worker\'s clock, which stands still while the Worker only computes (unpacking, reading rows). The real time and CPU time of each request are in Workers Observability.'),
    ),
  );
  // order 162: DBG's formats as files to drop, built from public data (invented numbers)
  const sample = (file, label) => el('a', { href: `/api/import/sample/${file}`, download: '' }, label);
  section.append(el(
    'p',
    { class: 'ic-panel-text' },
    'Showcase files, built from public data: ',
    sample('vendor-products', 'vendor products (plan 367)'),
    ', ',
    sample('vendor-pairs', 'vendor list (plan 250)'),
    ', ',
    // order 198: the vendor master (names, addresses, contracts)
    sample('vendor-master', 'vendor master (plan 187)'),
    ', ',
    sample('suspensions', 'suspensions (plan 394)'),
    ', ',
    // order 209: the Eurex print report, from the public futures figures (the rest Testdaten)
    sample('eurex-trading-report', 'Eurex trading quantities (plan 9620)'),
    '. ',
    // order 166b: the refusal rule on the drop field itself
    sample('suspensions-faulty', 'Faulty example file (Fehlerhafte Beispieldatei)'),
    ': suspensions for plan 394 with one wrong ISIN check digit; dropping it is refused with the row and the reason, and nothing is written.',
  ));
  if (!live) return section;
  const input = el('input', {
    type: 'file', id, class: 'ic-drop-input', accept: '.csv,.txt,.zip,.xls,.xlsx,.pdf',
  });
  const zone = el(
    'label',
    { for: id, class: 'ic-drop-zone' },
    el('span', { class: 'ic-drop-hint' }, 'Drop a file here, or choose one'),
    input,
  );
  const timer = el('span', { class: 'ic-timer', 'aria-live': 'polite' });
  const outcome = el('div', { class: 'ic-outcome', 'aria-live': 'polite' });
  section.append(zone, el('div', { class: 'ic-actions' }, timer), outcome);
  // a drop (or its retry) with the timer: the steps, the summary, and a kept file's retry
  const perform = async (label, work) => {
    outcome.replaceChildren(el('p', { class: 'ic-index-note' }, label));
    input.disabled = true;
    const start = performance.now();
    let doing = 'Importing';
    const tick = () => { timer.textContent = `${doing} … ${seconds(performance.now() - start)}`; };
    tick();
    const interval = setInterval(tick, 100);
    const r = await work((p) => { doing = `Sending part ${p.part} of ${p.parts}`; tick(); });
    clearInterval(interval);
    timer.textContent = '';
    input.disabled = false;
    input.value = '';
    if (r.result?.steps) outcome.append(timelineNode(r.result.steps));
    if (r.result?.plan) outcome.append(el('p', { class: 'ic-index-note' }, dropSummary(r.result)));
    if (r.ok) {
      outcome.append(el('p', { class: 'ic-result' }, `Done after ${seconds(r.result.totalMs)}${r.result.title ? `: ${r.result.title}` : ''}`), ...resultsNode(r.result));
    } else {
      outcome.append(errorNode(r.error, 'to drop a file.'));
      if (r.result || r.error?.kind === 'input') outcome.append(el('p', { class: 'ic-index-note' }, NOTHING_WRITTEN));
    }
    const stored = r.result?.stored;
    if (stored) outcome.append(el('p', { class: 'ic-index-note' }, keptText(stored)));
    if (stored?.kept) {
      const again = el('button', { type: 'button', class: 'button secondary' }, 'Retry from the stored copy');
      again.addEventListener('click', () => {
        // eslint-disable-next-line no-use-before-define
        retry(stored);
      });
      outcome.append(el('div', { class: 'ic-actions' }, again));
    }
    ctx.onImported();
  };
  const retry = (stored) => perform(`Retry: ${stored.name}`, () => runRetry(stored.key, deps));
  const send = async (file) => {
    if (!file) return;
    await perform(`File: ${file.name} (${num(file.size)} bytes)`, (onProgress) => runDrop(file, { ...deps, onProgress }));
  };
  input.addEventListener('change', () => send(input.files?.[0]));
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('is-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-over');
    if (!input.disabled) send(e.dataTransfer?.files?.[0]);
  });
  return section;
}

/**
 * the editorial override (order 167b): take one IR announcement copied by plan 9600 out of the
 * feed (the overlay answers 404 for it, the DA document is served after its preview), or put it
 * back (release-core.js); the page is chosen in the path browser (path-browser.js) or pasted.
 * Taking out goes through the Adobe sign-in, which creates the DA document and returns here.
 */
function buildRelease(live, deps) {
  const id = `ic-release-${Math.random().toString(36).slice(2, 7)}`;
  const section = el(
    'section',
    { class: 'ic-drop ic-release', 'aria-labelledby': `${id}-h` },
    el('h2', { id: `${id}-h` }, 'Editorial override: take a page out of the feed'),
    el('p', { class: 'ic-panel-text' }, 'The investor relations announcements come from a feed: plan 9600 copies them from www. As long as a page is in the feed, the feed decides what is online, and an editor\'s version in Document Authoring is ignored.'),
    el('p', { class: 'ic-panel-text' }, 'An override cuts one page off from the feed. The feed stops updating it, even if the announcement changes on www. The full announcement becomes a document in Document Authoring, where editors change and publish it. Adobe asks you to sign in first, because the document is created in your name. The page online stays as it is until then. All other pages stay in the feed.'),
    el('p', { class: 'ic-panel-text' }, 'You can reconnect the page at any time. The feed\'s version then replaces what is online, and the document is kept.'),
  );
  if (!live) return section;
  const fetchFn = deps.fetchFn || undefined;
  const input = el('input', {
    type: 'text', id: `${id}-path`, class: 'ic-release-input', placeholder: '/dbg-en/investor-relations/announcements-and-services/…', autocomplete: 'off', spellcheck: 'false',
  });
  const browse = el('button', { type: 'button', class: 'button secondary', 'aria-expanded': 'false' }, 'Browse pages');
  const button = el('button', { type: 'submit', class: 'button' }, 'Take out of the feed');
  const chosen = el('p', { class: 'ic-index-note', 'aria-live': 'polite' });
  let out = new Set();
  let browser;
  const toggle = (open) => {
    browse.setAttribute('aria-expanded', String(open));
    browse.textContent = open ? 'Close' : 'Browse pages';
    if (open) browser.open();
    else browser.close();
  };
  browser = pathBrowser(el, {
    fetchFn,
    isOut: (path) => out.has(path),
    onChoose: (page) => {
      input.value = page.path;
      chosen.replaceChildren('Chosen: ', pageLink(page.path, page.title), page.date ? `, ${page.date}` : '');
      toggle(false);
      button.focus();
    },
  });
  browse.addEventListener('click', () => toggle(browser.node.hidden));
  input.addEventListener('input', () => chosen.replaceChildren());
  const form = el(
    'form',
    { class: 'ic-release-form' },
    el('label', { for: `${id}-path` }, 'Page: browse for it, or paste its address'),
    el('div', { class: 'ic-release-path' }, input, browse),
    browser.node,
    chosen,
    el('div', { class: 'ic-actions' }, button),
  );
  const outcome = el('div', { class: 'ic-outcome', 'aria-live': 'polite' });
  const list = el('div', { class: 'ic-release-list' });
  section.append(form, outcome, list);
  const showOutcome = (r) => outcome.replaceChildren(...[
    el('p', { class: r.state === 'failed' ? 'ic-error' : 'ic-result' }, releaseOutcome(r)),
    r.state === 'released' && el('p', { class: 'ic-index-note' }, el('a', { href: `${DA_EDIT}${r.path}`, target: '_blank', rel: 'noopener' }, 'Open the page in Document Authoring')),
  ].filter(Boolean));
  const show = async () => {
    const r = await loadReleased(fetchFn);
    if (r.error) {
      list.replaceChildren(errorNode(r.error, 'to see the pages out of the feed.'));
      return;
    }
    out = new Set(r.rows.map((row) => row.path));
    if (!r.rows.length) {
      list.replaceChildren(el('p', { class: 'ic-index-note' }, 'No overrides: every page is in the feed.'));
      return;
    }
    list.replaceChildren(el('h3', {}, 'Pages out of the feed'), el('ul', {}, ...r.rows.map((row) => {
      const undo = el('button', { type: 'button', class: 'button secondary', 'aria-label': `Reconnect ${row.path} to the feed` }, 'Reconnect to the feed');
      undo.addEventListener('click', async () => {
        undo.disabled = true;
        const u = await release(row.path, { undo: true }, fetchFn);
        if (u.ok) showOutcome(u.result);
        else outcome.replaceChildren(errorNode(u.error, 'to reconnect the page.'));
        await show();
      });
      return el(
        'li',
        {},
        el('a', { href: row.da, target: '_blank', rel: 'noopener' }, row.path),
        ` · ${row.by} · ${row.at} `,
        undo,
      );
    })));
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    button.disabled = true;
    const r = await release(input.value, {}, fetchFn);
    if (r.ok) {
      outcome.replaceChildren(el('p', { class: 'ic-index-note' }, 'Creating the document in Document Authoring …'));
      window.location.assign(r.result.signIn);
      return;
    }
    button.disabled = false;
    outcome.replaceChildren(errorNode(r.error, 'to take the page out of the feed.'));
  });
  // back from the sign-in: its result, shown once
  const result = overrideResult(document.cookie);
  if (result) {
    document.cookie = `${RESULT_COOKIE}=; Path=/migration-status; Max-Age=0; Secure; SameSite=Lax`;
    showOutcome(result);
    show().then(() => outcome.scrollIntoView({ block: 'center' }));
  } else show();
  return section;
}

function buildPlans(live, deps, ctx) {
  const id = `ic-plans-${Math.random().toString(36).slice(2, 7)}`;
  const section = el(
    'section',
    { class: 'ic-plans', 'aria-labelledby': `${id}-h` },
    el('h2', { id: `${id}-h` }, 'Import plans'),
    el('p', { class: 'ic-panel-text' }, 'Feeds that run on their own: editors list them in a sheet (plan, feed, every, active), and the one-minute cron runs every active plan that is due.'),
    el('p', {}, el('a', { href: PLANS_SHEET_URL, target: '_blank', rel: 'noopener' }, 'Edit plans in Document Authoring')),
  );
  if (!live) return { section, start: () => {} };

  const status = el('p', { class: 'ic-runs-status', 'aria-live': 'polite' }, 'Loading …');
  const tbody = el('tbody');
  const heads = ['Plan', 'Feed', 'Every', 'Active', 'State', 'Last run', 'Summary', 'Next run', 'Result'];
  const table = el(
    'table',
    { class: 'ic-runs-table ic-plans-table' },
    el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
    tbody,
  );
  const timer = el('p', { class: 'ic-timer', 'aria-live': 'polite' });
  const outcome = el('div', { class: 'ic-outcome', 'aria-live': 'polite' });
  section.append(status, el('div', { class: 'ic-table-wrap', tabindex: '0', 'aria-label': 'Import plans' }, table), timer, outcome);

  let running = '';
  const render = (rows) => {
    const focused = document.activeElement?.dataset?.plan;
    tbody.replaceChildren(...rows.map((row) => {
      const planCell = el('td', { class: 'ic-plan' }, el('span', { class: 'ic-plan-name' }, row.plan));
      if (row.canRun) {
        const button = el('button', {
          type: 'button', class: 'button secondary ic-plan-run', 'data-plan': row.plan, 'aria-label': `Run plan ${row.plan} now`,
        }, 'Run now');
        button.disabled = Boolean(running);
        // eslint-disable-next-line no-use-before-define
        button.addEventListener('click', () => run(row.plan));
        planCell.append(button);
      }
      const last = el('td', { class: `ic-plan-last${row.lastOk === false ? ' is-failed' : ''}` }, row.lastRun);
      if (row.lastError) last.append(el('span', { class: 'ic-plan-sub' }, row.lastError));
      const state = el('td', {}, el('span', { class: `ic-plan-state is-${row.state}` }, row.stateLabel));
      if (row.error) state.append(el('span', { class: 'ic-plan-sub' }, row.error));
      const summary = el('td', { class: 'ic-plan-summary' }, row.summary || '–');
      if (row.fileDate) summary.append(el('span', { class: 'ic-plan-sub' }, row.fileDate));
      return el(
        'tr',
        {},
        planCell,
        el('td', {}, row.feed),
        el('td', {}, row.every),
        el('td', {}, row.active),
        state,
        last,
        summary,
        el('td', { class: 'ic-time' }, row.next),
        el('td', {}, row.results.length ? row.results.map((l) => pageLink(l.href, l.text)) : '–'),
      );
    }));
    if (focused) tbody.querySelector(`[data-plan="${CSS.escape(focused)}"]`)?.focus();
  };
  const refresh = async () => {
    const r = await loadPlans(deps);
    if (r.error) {
      status.replaceChildren(errorNode(r.error, 'to see the import plans.'));
      return;
    }
    const rows = planRows(r);
    status.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'plan' : 'plans'} in the sheet ${r.sheet || '/import-plans'}.` : 'The sheet lists no plans yet.';
    render(rows);
  };
  async function run(plan) {
    if (running) return;
    running = plan;
    tbody.querySelectorAll('.ic-plan-run').forEach((b) => { b.disabled = true; });
    outcome.replaceChildren();
    const start = performance.now();
    const tick = () => { timer.textContent = `Running ${plan} … ${seconds(performance.now() - start)}`; };
    tick();
    const interval = setInterval(tick, 100);
    const r = await runPlan(plan, deps);
    clearInterval(interval);
    timer.textContent = '';
    running = '';
    outcome.replaceChildren(...planResult(r, plan));
    await refresh();
    tbody.querySelector(`[data-plan="${CSS.escape(plan)}"]`)?.focus();
    ctx.onImported();
  }
  const start = () => {
    refresh();
    pollWhileVisible(refresh, PLANS_REFRESH_MS);
  };
  return { section, start };
}

function buildRuns(deps) {
  // a failed drop kept in the store (7 days): imported again from the stored copy
  let refresh;
  const retryButton = (row) => {
    const b = el('button', { type: 'button', class: 'button secondary ic-retry', 'aria-label': `Retry ${row.title}` }, 'Retry');
    b.addEventListener('click', async () => {
      b.disabled = true;
      b.textContent = 'Retrying …';
      const r = await runRetry(row.retryKey, deps);
      b.replaceWith(el('span', { class: 'ic-index-note' }, r.ok ? 'Retried: ok' : `Retried: ${r.error?.message || 'failed'}`));
      refresh();
    });
    return b;
  };
  const status = el('p', { class: 'ic-runs-status', 'aria-live': 'polite' }, 'Loading …');
  const tbody = el('tbody');
  const table = el(
    'table',
    { class: 'ic-runs-table' },
    el('thead', {}, el('tr', {}, ['Time', 'Feed', 'Title', 'File', 'Total', 'Searchable after', 'OK', 'By'].map((h) => el('th', { scope: 'col' }, h)))),
    tbody,
  );
  const section = el(
    'section',
    { class: 'ic-runs' },
    el('h2', {}, 'Recent imports'),
    status,
    el('div', { class: 'ic-table-wrap', tabindex: '0', 'aria-label': 'Recent imports' }, table),
  );
  refresh = async () => {
    const r = await loadRuns(deps);
    if (r.error) {
      status.replaceChildren(errorNode(r.error, 'to see recent imports.'));
      return;
    }
    const rows = runRows(r.items);
    const count = rows.length === 1 ? 'The last import.' : `The last ${rows.length} imports, newest first.`;
    status.textContent = rows.length ? `${count} A dropped file whose import failed is kept 7 days for a retry.` : 'No imports yet.';
    tbody.replaceChildren(...rows.map((row) => el(
      'tr',
      { class: row.ok ? 'is-ok' : 'is-failed' },
      el('td', { class: 'ic-time' }, row.time),
      el('td', {}, row.feed),
      el('td', { class: 'ic-title' }, row.href ? pageLink(row.href, row.title) : row.title),
      // order 202: a dropped file's size (and parts); a failed drop kept for a retry gets a button
      el('td', { class: 'ic-file' }, row.size || '', row.retryKey ? retryButton(row) : ''),
      el('td', { class: 'ic-total' }, row.total),
      el('td', { class: 'ic-searchable' }, row.searchable),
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
  const ctx = { onImported: refresh };
  const plans = buildPlans(live, deps, ctx);
  const note = live ? null : el(
    'p',
    { class: 'ic-note' },
    'Imports run on the showcase host behind the Adobe sign-in, the only place where the sign-in cookie they need exists: ',
    el('a', { href: `https://${HOST}${PAGE}` }, `${HOST}${PAGE}`),
    '. This preview shows the page without the import buttons.',
  );
  block.replaceChildren(...[
    note,
    plans.section,
    buildDrop(live, deps, ctx),
    buildRelease(live, deps),
    about.childNodes.length ? about : null,
    runs?.section,
  ].filter(Boolean));
  refresh();
  plans.start();
}
