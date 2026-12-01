/**
 * approvals — four-eyes publishing of group pages (/api/import/approvals, docs/api/README.md):
 * an editor asks for a previewed page to be published, a second person approves it, and only
 * then the Worker publishes exactly the version that was asked for. Ask form on top, then the
 * requests with a status filter in the address (?status=), decisions on pending requests and,
 * once approved, links to the live page, its audit trail and its versions. Refreshes every 30 s
 * while visible. The routes need the Adobe sign-in of the brand host: elsewhere the block shows a
 * note with a link there, without asking. decorate(block, { fetchFn, hostname, pathname }) takes
 * stubs for a browser check.
 */
import { loadCSS } from '../../scripts/aem.js';
import {
  el, pageLang, nextId, pollWhileVisible,
} from '../../scripts/market.js';
import {
  HOST, STATUSES, REFRESH_MS, NOTE_MAX, parseStatus, statusQuery, decideView, rowView, pagePaths,
  addItem, replaceItem, summaryLine, isApprovalHost, loadApprovals, ask, decide, label,
} from './approvals-core.js';

function link(href, text) {
  const a = el('a', '', text);
  a.href = href;
  return a;
}

function fact(dl, term, value) {
  if (value === '' || value === null || value === undefined) return;
  const wrap = el('div', 'approvals-fact');
  wrap.append(el('dt', '', term), el('dd', '', String(value)));
  dl.append(wrap);
}

export default function decorate(block, options = {}) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const {
    fetchFn, hostname = window.location.hostname, pathname = window.location.pathname,
  } = options;
  const deps = fetchFn ? { fetchFn } : {};
  const lang = pageLang();
  const t = (key) => label(key, lang);

  if (!isApprovalHost(hostname)) {
    const note = el('p', 'approvals-note is-signin', t('signin'));
    note.append(document.createTextNode(' '), link(`${HOST}${pathname}`, `${new URL(HOST).hostname}${pathname}`));
    block.replaceChildren(note);
    return;
  }

  let status = parseStatus(window.location.search);
  let data = null;
  let at = null;
  let request = 0;

  /* ask form */
  const ids = {
    page: nextId('approvals-page'),
    list: nextId('approvals-pages'),
    note: nextId('approvals-note'),
    status: nextId('approvals-status'),
    at: nextId('approvals-at'),
  };
  const askForm = el('form', 'approvals-ask');
  const pageInput = el('input');
  Object.assign(pageInput, {
    id: ids.page, type: 'text', required: true, autocomplete: 'off', spellcheck: false, placeholder: t('pageHint'),
  });
  pageInput.setAttribute('list', ids.list);
  const datalist = el('datalist');
  datalist.id = ids.list;
  const noteInput = el('textarea');
  Object.assign(noteInput, { id: ids.note, rows: 2, maxLength: NOTE_MAX });
  // optional publish time (order 83): approved before it, the page is published at that time
  const atInput = el('input');
  Object.assign(atInput, { id: ids.at, type: 'datetime-local', step: 60 });
  const askButton = el('button', 'button primary', t('ask'));
  askButton.type = 'submit';
  const askMessage = el('p', 'approvals-message');
  askMessage.setAttribute('role', 'status');
  const field = (id, text, control) => {
    const wrap = el('div', 'approvals-field');
    const l = el('label', '', text);
    l.htmlFor = id;
    wrap.append(l, control);
    return wrap;
  };
  askForm.append(el('h2', '', t('askTitle')), field(ids.page, t('page'), pageInput), datalist, field(ids.note, t('note'), noteInput), field(ids.at, t('at'), atInput), askButton, askMessage);

  /* list */
  const select = el('select');
  select.id = ids.status;
  STATUSES.forEach((s) => {
    const o = el('option', '', t(s));
    o.value = s;
    select.append(o);
  });
  select.value = status;
  const filter = el('div', 'approvals-field approvals-filter');
  const filterLabel = el('label', '', t('status'));
  filterLabel.htmlFor = ids.status;
  filter.append(filterLabel, select);
  const statusLine = el('p', 'approvals-line');
  statusLine.setAttribute('role', 'status');
  const message = el('div', 'approvals-list-message');
  const list = el('ol', 'approvals-list');
  const listSection = el('section', 'approvals-requests');
  listSection.append(el('h2', '', t('listTitle')), filter, statusLine, message, list);
  block.replaceChildren(askForm, listSection);

  const card = (item) => {
    const v = rowView(item, lang);
    const li = el('li', `approvals-item is-${v.status}`);
    li.dataset.id = v.id;
    const head = el('p', 'approvals-head');
    head.append(link(v.href, v.path), el('span', `approvals-badge is-${v.status}`, v.statusLabel));
    const dl = el('dl', 'approvals-facts');
    fact(dl, t('requestedBy'), v.requestedBy);
    if (v.sheetPreviewedBy) fact(dl, t('sheetPreviewedBy'), v.sheetPreviewedBy);
    if (v.pagePreviewedBy) fact(dl, t('pagePreviewedBy'), v.pagePreviewedBy);
    if (v.requesterNote) fact(dl, t('requesterNote'), v.requesterNote);
    fact(dl, t('requestedAt'), v.requestedAt);
    fact(dl, t('preview'), v.preview);
    if (v.publishAt) fact(dl, t('publishAt'), v.publishAt);
    if (v.publishedAt) fact(dl, t('publishedAt'), v.publishedAt);
    fact(dl, t('note').replace(' (optional)', ''), v.note);
    if (v.decided) {
      fact(dl, t('decidedBy'), v.decided.by);
      fact(dl, t('decidedAt'), v.decided.at);
      fact(dl, t('decisionNote'), v.decided.note);
      if (v.status === 'approved' || v.status === 'failed') fact(dl, t('publishStatus'), v.decided.publishStatus ?? '');
    }
    li.append(head, dl);
    if (v.links) {
      const links = el('p', 'approvals-links');
      links.append(link(v.links.live, t('live')), link(v.links.audit, t('audit')), link(v.links.versions, t('versions')));
      li.append(links);
    }
    const who = decideView(item, data, lang);
    if (who.reason) li.append(el('p', 'approvals-reason', who.reason));
    if (who.canDecide) {
      const noteId = nextId('approvals-decision');
      const decision = el('div', 'approvals-decide');
      const area = el('textarea');
      Object.assign(area, { id: noteId, rows: 2, maxLength: NOTE_MAX });
      area.dataset.draft = String(v.id);
      const l = el('label', '', t('decisionField'));
      l.htmlFor = noteId;
      const approve = el('button', 'button primary', t('approve'));
      const reject = el('button', 'button secondary', t('reject'));
      [approve, reject].forEach((b) => { b.type = 'button'; });
      approve.dataset.action = `approve-${v.id}`;
      reject.dataset.action = `reject-${v.id}`;
      const out = el('p', 'approvals-message');
      out.setAttribute('role', 'status');
      const run = async (kind) => {
        [approve, reject].forEach((b) => { b.disabled = true; });
        const r = await decide(v.id, kind, area.value, { ...deps, lang });
        if (r.item) data.items = replaceItem(data.items, r.item);
        if (r.error) {
          // eslint-disable-next-line no-use-before-define
          if (r.error.kind === 'changed' || r.error.kind === 'decided') await load();
          // eslint-disable-next-line no-use-before-define
          else if (r.item) render();
          const target = list.querySelector(`[data-id="${v.id}"] .approvals-message`) || message;
          target.textContent = r.error.message;
          target.classList.add('is-error');
          [approve, reject].forEach((b) => { b.disabled = false; });
          return;
        }
        // eslint-disable-next-line no-use-before-define
        render();
      };
      approve.addEventListener('click', () => run('approve'));
      reject.addEventListener('click', () => run('reject'));
      const buttons = el('div', 'approvals-buttons');
      // no approve while the admin log names nobody for a sheet request (order 92)
      buttons.append(...(who.canApprove === false ? [reject] : [approve, reject]));
      decision.append(l, area, buttons);
      li.append(decision);
      li.append(out);
    } else {
      const out = el('p', 'approvals-message');
      out.setAttribute('role', 'status');
      li.append(out);
    }
    return li;
  };

  function render() {
    if (!data) return;
    // keep decision notes being typed and the focus across a refresh
    const drafts = Object.fromEntries([...list.querySelectorAll('textarea[data-draft]')].map((a) => [a.dataset.draft, a.value]));
    const focused = document.activeElement;
    const focusKey = focused?.dataset?.draft ? `draft-${focused.dataset.draft}` : focused?.dataset?.action;
    // the server filtered by status; a request decided here stays visible with its new links
    // until the next refresh
    const { items } = data;
    statusLine.textContent = summaryLine(items.length, at, status, lang);
    if (items.length) message.replaceChildren();
    else message.replaceChildren(el('p', 'approvals-empty', t('empty')));
    list.replaceChildren(...items.map(card));
    list.querySelectorAll('textarea[data-draft]').forEach((a) => { a.value = drafts[a.dataset.draft] || ''; });
    if (focusKey) {
      const again = focusKey.startsWith('draft-')
        ? list.querySelector(`textarea[data-draft="${focusKey.slice(6)}"]`)
        : list.querySelector(`[data-action="${focusKey}"]`);
      again?.focus();
    }
  }

  async function load() {
    request += 1;
    const mine = request;
    if (!data) message.replaceChildren(el('p', 'data-loading', t('loading')));
    const r = await loadApprovals(status, deps);
    if (mine !== request) return;
    if (r.items) {
      data = r;
      at = new Date().toISOString();
      render();
      return;
    }
    data = null;
    list.replaceChildren();
    statusLine.textContent = '';
    const note = el('p', `approvals-note is-${r.status === 401 ? 'signin' : 'error'}`);
    if (r.status === 401) {
      note.append(document.createTextNode(`${t('signin')} `), link(`${HOST}${pathname}`, `${new URL(HOST).hostname}${pathname}`));
    } else {
      note.textContent = t('unreachable');
    }
    message.replaceChildren(note);
  }

  askForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    askMessage.classList.remove('is-error');
    askMessage.textContent = '';
    askButton.disabled = true;
    const r = await ask(pageInput.value, noteInput.value, { ...deps, lang, at: atInput.value });
    askButton.disabled = false;
    if (r.error) {
      askMessage.textContent = r.error.message;
      askMessage.classList.add('is-error');
      return;
    }
    askMessage.textContent = t('asked');
    pageInput.value = '';
    noteInput.value = '';
    atInput.value = '';
    if (status === 'pending' || status === 'all') {
      data.items = addItem(data.items, r.item);
      render();
    } else {
      status = 'pending';
      select.value = status;
      window.history.replaceState(null, '', `${window.location.pathname}${statusQuery(status)}${window.location.hash}`);
      await load();
    }
  });
  select.addEventListener('change', () => {
    status = select.value;
    window.history.pushState(null, '', `${window.location.pathname}${statusQuery(status)}${window.location.hash}`);
    load();
  });
  window.addEventListener('popstate', () => {
    status = parseStatus(window.location.search);
    select.value = status;
    load();
  });

  fetch('/query-index.json?limit=1000')
    .then((resp) => (resp.ok ? resp.json() : null))
    .then((index) => datalist.replaceChildren(...pagePaths(index).map((p) => Object.assign(el('option'), { value: p }))))
    .catch(() => { /* the field still takes any path */ });

  load();
  pollWhileVisible(load, REFRESH_MS);
}
