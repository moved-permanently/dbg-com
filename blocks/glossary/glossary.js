/**
 * glossary — A–Z term list with search (source Börsenlexikon on-site search).
 *
 * Authoring: one row per term, in title order.
 *   cell 1  the term as a link to its article
 *   cell 2  the short definition (an empty cell keeps an empty definition line;
 *           leave the cell out for a term without one)
 * Controls run client-side over the authored rows: free-text search, first-letter
 * index (letters without terms disabled), hits per page, sort order and pagination.
 */

import { pageLabel } from '../../scripts/labels.js';

/** the block's words in the page language (scripts/labels.js; Börsenlexikon / Glossary) */
const i18n = () => ({
  placeholder: pageLabel('glossaryPlaceholder'),
  missing: pageLabel('glossaryMissing'),
  search: pageLabel('search'),
  reset: pageLabel('glossaryReset'),
  results: pageLabel('glossaryResults'),
  perPage: pageLabel('glossaryPerPage'),
  sort: pageLabel('glossarySort'),
  sorts: [['sTitle asc', pageLabel('glossaryTitleAsc')], ['sTitle desc', pageLabel('glossaryTitleDesc')], ['relevance', pageLabel('glossaryRelevance')]],
  pageSizes: [10, 20, 25, 50],
  pages: pageLabel('glossaryPages'),
  previous: pageLabel('previous'),
  next: pageLabel('next'),
});
let I18N;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const icon = (name) => el('i', `icon icon-${name}`);
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let uid = 0;

function readTerms(block) {
  return [...block.children].map((row, i) => {
    const [titleCell, descCell] = row.children;
    const a = titleCell?.querySelector('a[href]');
    const title = (a || titleCell)?.textContent.trim();
    if (!title) return null;
    const desc = descCell ? descCell.textContent.trim() : null;
    return {
      i,
      title,
      href: a ? a.href : null,
      desc,
      letter: fold(title).charAt(0).toUpperCase(),
      text: fold(`${title} ${desc || ''}`),
    };
  }).filter(Boolean);
}

function renderHit(t) {
  const hit = el('div', 'gl-hit');
  const h2 = el('h2', 'gl-hit-title');
  const a = el(t.href ? 'a' : 'span');
  if (t.href) a.href = t.href;
  a.textContent = t.title;
  h2.append(a);
  hit.append(h2);
  if (t.desc !== null) {
    const sub = el('div', 'gl-hit-subtitle');
    const p = el('p');
    if (t.desc) p.textContent = t.desc;
    else p.append(el('br'));
    sub.append(p);
    hit.append(sub);
  }
  return hit;
}

function pageItems(page, total) {
  if (total <= 7) return [...Array(total).keys()].map((p) => ({ p }));
  const start = Math.max(0, Math.min(page - 2, total - 5));
  const items = [];
  if (start > 0) items.push({ p: 0 });
  if (start > 1) items.push({ gap: true });
  for (let p = start, k = 0; p < start + 5; p += 1, k += 1) items.push({ p, wide: k > 2 });
  if (start + 5 < total - 1) items.push({ gap: true });
  if (start + 5 < total) items.push({ p: total - 1 });
  return items;
}

export default function decorate(block) {
  I18N = i18n(); // <html lang> is set by now
  const terms = readTerms(block);
  const state = {
    query: '', letter: '', size: 20, sort: 'sTitle asc', page: 0,
  };
  uid += 1;
  const id = `glossary-${uid}`;
  block.textContent = '';

  // ---- filter band ----
  const band = el('div', 'gl-filter');
  const form = el('form', 'gl-form');
  form.setAttribute('role', 'search');
  const field = el('div', 'gl-field');
  const input = el('input', 'gl-input');
  input.type = 'text';
  input.name = 'query';
  input.id = `${id}-query`;
  input.autocomplete = 'off';
  const label = el('label', 'gl-label');
  label.htmlFor = input.id;
  label.textContent = `${I18N.placeholder} `;
  const error = el('p', 'gl-error');
  error.textContent = I18N.missing;
  field.append(input, label, icon('search'), error);
  const inputRow = el('div', 'gl-input-row');
  inputRow.append(field);

  const actions = el('div', 'gl-actions');
  const submit = el('button', 'gl-submit');
  submit.type = 'submit';
  submit.textContent = I18N.search;
  const reset = el('button', 'gl-reset');
  reset.type = 'reset';
  reset.append(icon('close-big'), I18N.reset);
  actions.append(submit, reset);

  const letters = el('div', 'gl-letters');
  const present = new Set(terms.map((t) => t.letter));
  LETTERS.forEach((l) => {
    const b = el('button', 'gl-letter');
    b.type = 'button';
    b.value = l;
    b.textContent = l;
    if (!present.has(l)) {
      b.disabled = true;
      b.classList.add('disabled');
    }
    letters.append(b);
  });
  form.append(inputRow, actions, letters);
  band.append(form);

  // ---- results ----
  const results = el('div', 'gl-results');
  const head = el('div', 'gl-head');
  const line1 = el('div', 'gl-line');
  const count = el('h2', 'gl-count');
  const sortBox = el('div', 'gl-sort');
  const mkSelect = (name, lbl, options, value) => {
    const s = el('select', 'gl-select');
    s.name = name;
    s.id = `${id}-${name}`;
    options.forEach(([v, t]) => {
      const o = el('option');
      o.value = v;
      o.textContent = t;
      if (String(v) === String(value)) o.selected = true;
      s.append(o);
    });
    const l = el('label', 'gl-select-label');
    l.htmlFor = s.id;
    l.textContent = lbl;
    return [l, s];
  };
  const [sizeLabel, sizeSelect] = mkSelect('hitsPerPage', I18N.perPage, I18N.pageSizes.map((n) => [n, n]), state.size);
  const [sortLabel, sortSelect] = mkSelect('sort', I18N.sort, I18N.sorts, state.sort);
  sortBox.append(sizeLabel, sizeSelect, el('div', 'gl-vline'), sortLabel, sortSelect);
  line1.append(count, sortBox);
  const line2 = el('div', 'gl-line gl-line-pages');
  const topNav = el('nav', 'gl-pagination');
  topNav.setAttribute('aria-label', I18N.pages);
  line2.append(topNav);
  head.append(line1, line2);
  const hits = el('div', 'gl-hits');
  const bottomNav = el('nav', 'gl-pagination gl-pagination-bottom');
  bottomNav.setAttribute('aria-label', I18N.pages);
  results.append(head, hits, bottomNav);
  block.append(band, results);

  const filtered = () => {
    let list = terms;
    if (state.letter) list = list.filter((t) => t.letter === state.letter);
    if (state.query) {
      const words = fold(state.query).split(/\s+/).filter(Boolean);
      list = list.filter((t) => words.every((w) => t.text.includes(w)));
    }
    if (state.sort === 'sTitle desc') list = [...list].reverse();
    if (state.sort === 'relevance' && state.query) {
      const q = fold(state.query);
      const rank = (t) => {
        const ft = fold(t.title);
        if (ft === q) return 0;
        if (ft.startsWith(q)) return 1;
        return ft.includes(q) ? 2 : 3;
      };
      list = [...list].sort((a, b) => rank(a) - rank(b) || a.i - b.i);
    }
    return list;
  };

  const renderPagination = (nav, page, total) => {
    nav.textContent = '';
    nav.hidden = total < 2;
    const ul = el('ul', 'gl-pages');
    // control: previous / next stay buttons (disabled at the ends), so their aria-label is allowed
    const add = (content, cls, target, control = false) => {
      const li = el('li', `gl-page-item ${cls || ''}`.trim());
      const isButton = target !== undefined || control;
      const c = el(isButton ? 'button' : 'p', 'gl-page');
      if (isButton) {
        c.type = 'button';
        if (target !== undefined) c.dataset.page = target;
        else c.disabled = true;
      }
      if (typeof content === 'string') c.textContent = content;
      else c.append(content);
      li.append(c);
      ul.append(li);
      return c;
    };
    const prevBtn = add(icon('arrow-prev'), 'gl-prev', page > 0 ? page - 1 : undefined, true);
    prevBtn.setAttribute('aria-label', I18N.previous);
    pageItems(page, total).forEach((it) => {
      if (it.gap) add('...', 'gl-gap');
      else if (it.p === page) add(String(it.p + 1), 'gl-current').setAttribute('aria-current', 'page');
      else add(String(it.p + 1), it.wide ? 'gl-wide' : '', it.p);
    });
    const nextBtn = add(icon('arrow-next'), 'gl-next', page < total - 1 ? page + 1 : undefined, true);
    nextBtn.setAttribute('aria-label', I18N.next);
    nav.append(ul);
  };

  const render = () => {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / state.size));
    state.page = Math.min(state.page, pages - 1);
    count.textContent = `${list.length} ${I18N.results}`;
    hits.replaceChildren(...list.slice(state.page * state.size, (state.page + 1) * state.size)
      .map(renderHit));
    renderPagination(topNav, state.page, pages);
    renderPagination(bottomNav, state.page, pages);
    letters.querySelectorAll('.gl-letter').forEach((b) => {
      b.classList.toggle('active', b.value === state.letter);
      b.setAttribute('aria-pressed', String(b.value === state.letter));
    });
    block.classList.toggle('gl-has-input', !!input.value);
  };

  input.addEventListener('input', () => {
    block.classList.toggle('gl-has-input', !!input.value);
    block.classList.remove('gl-invalid');
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) {
      block.classList.add('gl-invalid');
      return;
    }
    state.query = q;
    state.page = 0;
    render();
  });
  form.addEventListener('reset', () => {
    state.query = '';
    state.letter = '';
    state.page = 0;
    block.classList.remove('gl-invalid');
    setTimeout(render);
  });
  letters.addEventListener('click', (e) => {
    const b = e.target.closest('.gl-letter');
    if (!b || b.disabled) return;
    state.letter = state.letter === b.value ? '' : b.value;
    state.page = 0;
    render();
  });
  sizeSelect.addEventListener('change', () => {
    state.size = Number(sizeSelect.value);
    state.page = 0;
    render();
  });
  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value;
    state.page = 0;
    render();
  });
  [topNav, bottomNav].forEach((nav) => nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-page]');
    if (!b) return;
    state.page = Number(b.dataset.page);
    render();
    if (nav === bottomNav) head.scrollIntoView({ block: 'start' });
  }));

  render();
}
