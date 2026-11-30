/**
 * page-archive — every published version of a group page (/api/archive, docs/api/README.md
 * "Page archive"): pick a page and a Frankfurt date and time, "Fassung anzeigen" shows the
 * version valid then (Gültig ab, title, link) and, side by side, that version and the current
 * page in two iframes (created only then). Below: all versions of the page, newest first.
 * Rows (optional): `path | /dbg-de` presets the page; a `?path=` in the address wins (links from
 * the audit trail).
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, readRows, renderSource, renderError, nextId,
} from '../../scripts/market.js';
import {
  frankfurtToIso, isoToFrankfurtInput, formatFrankfurt, oldestVersion, pageRows, archivePath,
  currentUrl, notFoundText, inputAtOrAfter, initialPath,
} from './archive-core.js';

const LANG = 'de';

function link(href, text) {
  const a = el('a', '', text);
  a.href = href;
  return a;
}

function frame(label, src, title) {
  const figure = el('figure', 'page-archive-frame');
  const iframe = el('iframe');
  iframe.src = src;
  iframe.title = title;
  iframe.loading = 'lazy';
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  figure.append(el('figcaption', '', label), iframe);
  return figure;
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  let path = initialPath(window.location.search, readRows(block).path);
  const ids = { page: nextId('page-archive-page'), at: nextId('page-archive-at'), list: nextId('page-archive-list') };

  /* form */
  const form = el('form', 'page-archive-form');
  const pageLabel = el('label', '', 'Seite');
  pageLabel.htmlFor = ids.page;
  const select = el('select');
  select.id = ids.page;
  const atLabel = el('label', '', 'Datum und Uhrzeit (Frankfurt)');
  atLabel.htmlFor = ids.at;
  const at = el('input');
  Object.assign(at, { id: ids.at, type: 'datetime-local', required: true });
  at.value = isoToFrankfurtInput(new Date());
  const submit = el('button', 'button primary', 'Fassung anzeigen');
  submit.type = 'submit';
  const pageField = el('div', 'page-archive-field is-page');
  pageField.append(pageLabel, select);
  const atField = el('div', 'page-archive-field');
  atField.append(atLabel, at);
  form.append(pageField, atField, submit);

  const result = el('div', 'page-archive-result');
  result.setAttribute('aria-live', 'polite');
  const frames = el('div', 'page-archive-frames');
  const listHead = el('h2', '', 'Fassungen dieser Seite');
  listHead.id = ids.list;
  const list = el('ol', 'page-archive-versions');
  list.setAttribute('aria-labelledby', ids.list);
  const listNote = el('p', 'page-archive-note');
  const versions = el('section', 'page-archive-list');
  versions.append(listHead, listNote, list);
  block.append(form, result, frames, versions);

  let items = [];
  let request = 0;

  const fillPages = (rows) => {
    const known = rows.some((r) => r.path === path);
    const option = (value, text) => Object.assign(el('option', '', text), { value });
    const preset = known ? [] : [option(path, path)];
    select.replaceChildren(...preset, ...rows.map((r) => option(r.path, `${r.title} (${r.path})`)));
    select.value = path;
  };
  fillPages([]);
  fetch('/query-index.json?limit=1000')
    .then((resp) => (resp.ok ? resp.json() : Promise.reject(new Error(`${resp.status}`))))
    .then((index) => fillPages(pageRows(index)))
    .catch(() => { /* keep the preset page only */ });

  async function loadList() {
    request += 1;
    const mine = request;
    listNote.textContent = 'Fassungen werden geladen …';
    list.replaceChildren();
    try {
      const data = await fetchApi(archivePath(path));
      if (mine !== request) return;
      items = Array.isArray(data.items) ? data.items : [];
      listNote.textContent = items.length
        ? `${items.length} ${items.length === 1 ? 'Fassung' : 'Fassungen'}, die neueste zuerst.`
        : 'Für diese Seite gibt es noch keine archivierte Fassung.';
      list.replaceChildren(...items.map((v) => {
        const li = el('li');
        li.append(link(v.url, `Gültig ab ${formatFrankfurt(v.validFrom)}`), document.createTextNode(` – ${v.title || path}`));
        return li;
      }));
      renderSource(block, data.meta, LANG);
      renderError(block, null);
    } catch (error) {
      if (mine !== request) return;
      listNote.textContent = '';
      renderError(block, error, LANG, false);
    }
  }

  function showFrames(version) {
    frames.replaceChildren(
      frame(`Archiv, gültig ab ${formatFrankfurt(version.validFrom)}`, version.url, `Archivierte Fassung: ${version.title || path}`),
      frame('Aktuell', currentUrl(path), `Aktuelle Fassung: ${version.title || path}`),
    );
  }

  async function show() {
    const iso = frankfurtToIso(at.value);
    if (!iso) {
      at.setAttribute('aria-invalid', 'true');
      result.replaceChildren(el('p', 'data-error', 'Bitte ein Datum mit Uhrzeit angeben.'));
      return;
    }
    at.removeAttribute('aria-invalid');
    result.replaceChildren(el('p', 'data-loading', 'Fassung wird gesucht …'));
    submit.disabled = true;
    try {
      const data = await fetchApi(archivePath(path, iso));
      const v = data.version || {};
      const head = el('p', 'page-archive-valid', `Gültig ab ${formatFrankfurt(v.validFrom)}`);
      const open = el('p', 'page-archive-open');
      open.append(link(v.url, 'Archivierte Fassung öffnen'));
      result.replaceChildren(head, el('p', 'page-archive-title', v.title || path), open);
      showFrames(v);
    } catch (error) {
      frames.replaceChildren();
      if (error.status === 404) {
        const oldest = oldestVersion(items);
        const note = el('p', 'page-archive-note', notFoundText(oldest));
        result.replaceChildren(note);
        if (oldest) {
          const first = el('button', 'button secondary', `Erste Fassung anzeigen (${formatFrankfurt(oldest.validFrom)})`);
          first.type = 'button';
          first.addEventListener('click', () => {
            at.value = inputAtOrAfter(oldest.validFrom);
            show();
          });
          result.append(first);
        }
      } else {
        result.replaceChildren(el('p', 'data-error', `Die Fassung konnte nicht geladen werden: ${error.message}`));
      }
    } finally {
      submit.disabled = false;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    show();
  });
  select.addEventListener('change', () => {
    path = select.value;
    result.replaceChildren();
    frames.replaceChildren();
    loadList();
  });
  loadList();
}
