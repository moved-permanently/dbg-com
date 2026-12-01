/**
 * audit-trail — the change log of both brands (GET /api/import/audit, docs/api/README.md): who
 * previewed, published, withdrew or reindexed which page when. Filters (period, brand, action,
 * path prefix, person) live in the address (?since=&brand=&action=&path=&user=) so a
 * filtered view can be shared; the table refreshes every 30 s while the tab is visible. The
 * route needs the Adobe sign-in of the brand host (same origin, like the import routes):
 * elsewhere the block shows a note with a link there, without asking.
 * decorate(block, { fetchFn, pathname, hostname }) takes
 * stubs for a browser check.
 */
import { loadCSS } from '../../scripts/aem.js';
import {
  el, pageLang, nextId, pollWhileVisible,
} from '../../scripts/market.js';
import {
  SINCE, BRANDS, ACTIONS, REFRESH_MS, parseState, stateQuery, auditRows, errorState, summaryLine,
  loadAudit, label, actionLabel, isAuditHost,
} from './audit-core.js';

function select(id, options, value) {
  const s = el('select');
  s.id = id;
  options.forEach(([v, text]) => {
    const o = el('option', '', text);
    o.value = v;
    s.append(o);
  });
  s.value = value;
  return s;
}

function field(labelText, control) {
  const wrap = el('div', 'audit-trail-field');
  const l = el('label', '', labelText);
  l.htmlFor = control.id;
  wrap.append(l, control);
  return wrap;
}

function link(href, text) {
  const a = el('a', '', text);
  a.href = href;
  return a;
}

export default function decorate(block, options = {}) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const {
    fetchFn, pathname = window.location.pathname, hostname = window.location.hostname,
  } = options;
  const deps = fetchFn ? { fetchFn } : {};
  const lang = pageLang();
  const t = (key) => label(key, lang);
  let state = parseState(window.location.search);

  /* filters */
  const ids = {
    since: nextId('audit-since'), brand: nextId('audit-brand'), action: nextId('audit-action'), path: nextId('audit-path'), user: nextId('audit-user'), caption: nextId('audit-caption'),
  };
  const since = select(ids.since, SINCE.map((s) => [s, t(s)]), state.since);
  const brand = select(ids.brand, BRANDS.map((b) => [b, t(b)]), state.brand);
  const action = select(ids.action, [['', t('allActions')], ...ACTIONS.map((a) => [a, actionLabel(a, lang)])], state.action);
  const path = el('input');
  Object.assign(path, {
    id: ids.path, type: 'search', value: state.path, placeholder: t('pathHint'), autocomplete: 'off', spellcheck: false,
  });
  const user = el('input');
  Object.assign(user, {
    id: ids.user, type: 'search', value: state.user, placeholder: t('personHint'), autocomplete: 'off', spellcheck: false,
  });
  const apply = el('button', 'button secondary', t('apply'));
  apply.type = 'submit';
  const form = el('form', 'audit-trail-filters');
  form.setAttribute('role', 'search');
  const pathField = field(t('path'), path);
  pathField.classList.add('is-path');
  const userField = field(t('person'), user);
  userField.classList.add('is-person');
  form.append(field(t('since'), since), field(t('brand'), brand), field(t('action'), action), pathField, userField, apply);

  /* status and table */
  const status = el('p', 'audit-trail-status');
  status.setAttribute('role', 'status');
  const message = el('div', 'audit-trail-message');
  const table = el('table');
  const caption = el('caption', '', t('caption'));
  caption.id = ids.caption;
  const head = el('tr');
  [t('time'), t('brand'), t('action'), t('page'), t('user'), t('result'), t('duration')].forEach((h, i) => {
    const th = el('th', i === 5 || i === 6 ? '' : 'is-text', h);
    th.scope = 'col';
    head.append(th);
  });
  const thead = el('thead');
  thead.append(head);
  const tbody = el('tbody');
  table.append(caption, thead, tbody);
  const scroll = el('div', 'data-scroll');
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-labelledby', ids.caption);
  scroll.tabIndex = 0;
  scroll.append(table);
  scroll.hidden = true;
  block.replaceChildren(form, status, message, scroll);

  let items = null;
  let at = null;
  let request = 0;

  const render = () => {
    if (!items) return;
    const rows = auditRows(items, state, lang);
    status.textContent = summaryLine(rows.length, at, state.since, lang);
    message.replaceChildren();
    if (!rows.length) {
      scroll.hidden = true;
      tbody.replaceChildren();
      message.append(el('p', 'audit-trail-empty', t('empty')));
      return;
    }
    scroll.hidden = false;
    tbody.replaceChildren(...rows.map((r) => {
      const tr = el('tr', r.result.kind === 'refused' ? 'is-refused' : '');
      const time = el('time', '', r.time);
      time.dateTime = r.datetime;
      const timeCell = el('td', 'is-text audit-trail-time');
      timeCell.append(time);
      const page = el('td', 'is-text audit-trail-page');
      page.append(r.href ? link(r.href, r.path) : document.createTextNode(r.path));
      if (r.archive) {
        const versions = link(r.archive, t('versions'));
        versions.className = 'audit-trail-versions';
        page.append(document.createTextNode(' '), versions);
      }
      const result = el('td', `audit-trail-result is-${r.result.kind}`);
      result.append(el('span', '', r.result.text));
      const who = el('td', 'is-text audit-trail-user', r.user);
      if (r.userDetail) who.append(el('span', 'audit-trail-user-key', r.userDetail));
      tr.append(timeCell, el('td', 'is-text', r.brand), el('td', 'is-text', r.action), page, who, result, el('td', '', r.ms));
      return tr;
    }));
  };

  async function load() {
    request += 1;
    const mine = request;
    if (!items) message.replaceChildren(el('p', 'data-loading', t('loading')));
    // elsewhere (aem.page previews, localhost) there is no session: the sign-in note, no request
    const r = isAuditHost(hostname) ? await loadAudit(state, deps) : { status: 401 };
    if (mine !== request) return;
    if (r.items) {
      items = r.items;
      at = new Date().toISOString();
      render();
      return;
    }
    const e = errorState(r.status, pathname, r.body, lang);
    items = null;
    status.textContent = '';
    scroll.hidden = true;
    tbody.replaceChildren();
    const note = el('p', `audit-trail-note is-${e.kind}`, e.message);
    if (e.href) note.append(document.createTextNode(' '), link(e.href, e.href.replace(/^https:\/\//, '')));
    message.replaceChildren(note);
  }

  const go = (next, push = true) => {
    // the brand filters in the browser; period, action, path and person ask the log again
    const serverChange = ['since', 'action', 'path', 'user'].some((k) => next[k] !== state[k]);
    state = next;
    path.value = state.path;
    user.value = state.user;
    const url = `${window.location.pathname}${stateQuery(state)}${window.location.hash}`;
    window.history[push ? 'pushState' : 'replaceState'](null, '', url);
    if (serverChange) load();
    else render();
  };
  const read = () => ({
    since: since.value,
    brand: brand.value,
    action: action.value,
    path: parseState(`?path=${encodeURIComponent(path.value)}`).path,
    user: parseState(`?user=${encodeURIComponent(user.value)}`).user,
  });
  [since, brand, action].forEach((s) => s.addEventListener('change', () => go(read())));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    go(read());
  });
  window.addEventListener('popstate', () => {
    const next = parseState(window.location.search);
    since.value = next.since;
    brand.value = next.brand;
    action.value = next.action;
    path.value = next.path;
    user.value = next.user;
    go(next, false);
  });

  load();
  if (isAuditHost(hostname)) pollWhileVisible(load, REFRESH_MS);
}
