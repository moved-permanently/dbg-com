/**
 * instrument-search: structured search over /api/instruments/search. Query field (ISIN, WKN or
 * name), facet filters with counts, sorting, paging, result count with the server time.
 * The state lives in the page address (?q=…&type=…) so a filtered view can be shared.
 * Optional row `scope | eurex` limits the search to Eurex products.
 */
import { loadCSS } from '../../scripts/aem.js';
import { fetchApi } from '../../scripts/api.js';
import {
  el, t, localeFor, pageLang, readRows, renderSource, renderError, nextId, scrollTable,
  formatNumber,
} from '../../scripts/market.js';
import {
  FACETS, SORTS, parseState, pageQuery, apiQuery, toggleValue, facetOptions, pagerItems,
  totalPages, resultSummary, formatCount, typedSearch,
} from './query.js';

const LIMIT = 20;
const SHOWN_OPTIONS = 8;
const DEBOUNCE_MS = 400;
const COLUMNS = ['type', 'issuer', 'underlying', 'maturity', 'strike', 'currency', 'venue'];

function formatDate(value, locale) {
  if (!value) return '–';
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const locale = localeFor(lang);
  const scope = (readRows(block).scope || '').toLowerCase() === 'eurex' ? 'eurex' : '';
  const facets = scope === 'eurex' ? FACETS.filter((f) => f !== 'venue') : FACETS;
  const ids = { q: nextId('instrument-search-q'), sort: nextId('instrument-search-sort') };
  const expanded = new Set();

  let state = parseState(window.location.search);
  let request = 0;
  let last = null;

  /* form */
  const form = el('form', 'instrument-search-form');
  form.setAttribute('role', 'search');
  const qLabel = el('label', '', t('query', lang));
  qLabel.htmlFor = ids.q;
  const input = el('input');
  Object.assign(input, {
    id: ids.q, type: 'search', name: 'q', autocomplete: 'off', spellcheck: false, value: state.q,
  });
  const submit = el('button', 'button primary', t('search', lang));
  submit.type = 'submit';
  const qRow = el('div', 'instrument-search-query');
  qRow.append(input, submit);
  const sortLabel = el('label', '', t('sort', lang));
  sortLabel.htmlFor = ids.sort;
  const sortSelect = el('select');
  sortSelect.id = ids.sort;
  SORTS.forEach((s) => {
    const option = el('option', '', t(s, lang));
    option.value = s;
    sortSelect.append(option);
  });
  sortSelect.value = state.sort;
  const qField = el('div', 'instrument-search-field is-query');
  qField.append(qLabel, qRow);
  const sortField = el('div', 'instrument-search-field is-sort');
  sortField.append(sortLabel, sortSelect);
  form.append(qField, sortField);
  if (scope) form.append(el('p', 'instrument-search-scope', t('eurexOnly', lang)));

  /* layout */
  const filters = el('details', 'instrument-search-filters');
  filters.append(el('summary', '', t('filters', lang)));
  const filterBody = el('div', 'instrument-search-facets');
  filters.append(filterBody);
  filters.open = window.matchMedia('(width >= 900px)').matches;
  const results = el('div', 'instrument-search-results');
  // until the first answer the results keep their usual height, so the footer does not jump
  results.classList.add('is-waiting');
  const status = el('p', 'instrument-search-status');
  status.setAttribute('role', 'status');
  const chips = el('div', 'instrument-search-chips');
  const tableSlot = el('div', 'instrument-search-table');
  const note = el('p', 'instrument-search-note');
  const pager = el('nav', 'instrument-search-pager');
  pager.setAttribute('aria-label', t('pages', lang));
  results.append(status, chips, tableSlot, note, pager);
  const layout = el('div', 'instrument-search-layout');
  layout.append(filters, results);
  block.append(form, layout);

  /* state changes */
  // eslint-disable-next-line no-use-before-define
  const go = (next, { push = true, focus } = {}) => {
    state = next;
    const url = `${window.location.pathname}${pageQuery(state)}${window.location.hash}`;
    if (push) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    // eslint-disable-next-line no-use-before-define
    load(focus);
  };

  function renderFacets(data) {
    filterBody.replaceChildren();
    facets.forEach((facet) => {
      const options = facetOptions(data?.facets?.[facet], state.filters[facet], facet);
      if (!options.length) return;
      const fieldset = el('fieldset', 'instrument-search-facet');
      fieldset.dataset.facet = facet;
      fieldset.append(el('legend', '', t(facet, lang)));
      if (facet === 'maturityYear') {
        const id = nextId('instrument-search-year');
        const label = el('label', 'visually-hidden', t(facet, lang));
        label.htmlFor = id;
        const select = el('select');
        select.id = id;
        const any = el('option', '', t('anyYear', lang));
        any.value = '';
        select.append(any);
        options.forEach((o) => {
          const option = el('option', '', `${o.value} (${formatCount(o.count, lang, data?.estimated)})`);
          option.value = o.value;
          option.selected = o.selected;
          select.append(option);
        });
        select.addEventListener('change', () => {
          const year = select.value ? [select.value] : [];
          const filtersNext = { ...state.filters, maturityYear: year };
          go({ ...state, filters: filtersNext, page: 1 }, { focus: `[data-facet="${facet}"] select` });
        });
        fieldset.append(label, select);
      } else {
        const list = el('ul');
        const open = expanded.has(facet);
        options.forEach((o, i) => {
          const li = el('li');
          if (i >= SHOWN_OPTIONS && !open && !o.selected) li.hidden = true;
          const label = el('label');
          const box = el('input');
          box.type = 'checkbox';
          box.value = o.value;
          box.checked = o.selected;
          box.addEventListener('change', () => {
            go(toggleValue(state, facet, o.value), {
              focus: `[data-facet="${facet}"] input[value="${CSS.escape(o.value)}"]`,
            });
          });
          label.append(
            box,
            el('span', 'instrument-search-option', o.value),
            el('span', 'instrument-search-count', formatCount(o.count, lang, data?.estimated)),
          );
          li.append(label);
          list.append(li);
        });
        fieldset.append(list);
        if (options.length > SHOWN_OPTIONS) {
          const more = el('button', 'instrument-search-more', open
            ? t('showLess', lang) : t('showMore', lang, { count: options.length }));
          more.type = 'button';
          more.setAttribute('aria-expanded', String(open));
          more.addEventListener('click', () => {
            if (open) expanded.delete(facet);
            else expanded.add(facet);
            renderFacets(last);
            filterBody.querySelector(`[data-facet="${facet}"] .instrument-search-more`)?.focus();
          });
          fieldset.append(more);
        }
      }
      filterBody.append(fieldset);
    });
  }

  function renderChips() {
    chips.replaceChildren();
    const active = facets.flatMap((f) => state.filters[f].map((value) => ({ f, value })));
    if (!active.length) return;
    const list = el('ul');
    list.setAttribute('aria-label', t('activeFilters', lang));
    active.forEach(({ f, value }) => {
      const li = el('li');
      const button = el('button', 'instrument-search-chip');
      button.type = 'button';
      button.setAttribute('aria-label', t('removeFilter', lang, { value: `${t(f, lang)} ${value}` }));
      button.append(el('span', '', `${t(f, lang)}: ${value}`), el('span', 'instrument-search-x', '×'));
      button.lastChild.setAttribute('aria-hidden', 'true');
      button.addEventListener('click', () => go(toggleValue(state, f, value), { focus: '.instrument-search-chips button, input[type="search"]' }));
      li.append(button);
      list.append(li);
    });
    const reset = el('button', 'instrument-search-reset', t('reset', lang));
    reset.type = 'button';
    reset.addEventListener('click', () => {
      const cleared = Object.fromEntries(FACETS.map((f) => [f, []]));
      go({ ...state, filters: cleared, page: 1 }, { focus: 'input[type="search"]' });
    });
    chips.append(list, reset);
  }

  function renderTable(items) {
    if (!items.length) {
      tableSlot.replaceChildren(el('p', 'instrument-search-empty', t('noResults', lang)));
      note.textContent = '';
      return;
    }
    const table = el('table');
    table.append(el('caption', 'visually-hidden', t('resultsCaption', lang)));
    const head = el('tr');
    ['name', ...COLUMNS].forEach((key) => {
      const th = el('th', key === 'name' ? 'is-text' : '', t(key, lang));
      th.scope = 'col';
      if (['type', 'issuer', 'underlying', 'venue'].includes(key)) th.classList.add('is-text');
      head.append(th);
    });
    const thead = el('thead');
    thead.append(head);
    const tbody = el('tbody');
    items.forEach((item) => {
      const tr = el('tr');
      const th = el('th', 'is-text');
      th.scope = 'row';
      th.append(el('span', 'instrument-search-name', item.name || item.isin));
      if (item.synthetic) {
        const tag = el('span', 'instrument-search-tag', t('synthetic', lang));
        th.append(document.createTextNode(' '), tag);
      }
      th.append(el('span', 'data-sub', [item.isin, item.wkn].filter(Boolean).join(' · ')));
      tr.append(th);
      COLUMNS.forEach((key) => {
        let text = item[key] ?? '–';
        if (key === 'maturity') text = formatDate(item.maturity, locale);
        if (key === 'strike') text = item.strike === null || item.strike === undefined ? '–' : formatNumber(item.strike, locale, Number.isInteger(item.strike) ? 0 : 2);
        const td = el('td', ['type', 'issuer', 'underlying', 'venue'].includes(key) ? 'is-text' : '', String(text));
        tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(thead, tbody);
    tableSlot.replaceChildren(scrollTable(table, nextId('instrument-search-results')));
    note.textContent = items.some((i) => i.synthetic) ? t('syntheticNote', lang) : '';
  }

  function renderPager(total, limit) {
    pager.replaceChildren();
    const pages = totalPages(total, limit);
    if (pages < 2) return;
    const list = el('ul');
    const add = (label, page, { current = false, aria } = {}) => {
      const li = el('li');
      if (page === null) {
        li.append(el('span', 'instrument-search-gap', label));
      } else {
        const button = el('button', current ? 'is-current' : '', label);
        button.type = 'button';
        if (aria) button.setAttribute('aria-label', aria);
        if (current) button.setAttribute('aria-current', 'page');
        button.disabled = page < 1 || page > pages;
        button.addEventListener('click', () => go({ ...state, page }, { focus: '.instrument-search-pager .is-current' }));
        li.append(button);
      }
      list.append(li);
    };
    add(t('previous', lang), state.page - 1);
    pagerItems(state.page, pages).forEach((item) => {
      if (item === '…') add('…', null);
      else {
        add(formatNumber(item, locale, 0), item, {
          current: item === state.page, aria: t('page', lang, { page: formatNumber(item, locale, 0) }),
        });
      }
    });
    add(t('next', lang), state.page + 1);
    pager.append(list);
  }

  let pending = null;
  async function load(focus) {
    request += 1;
    const mine = request;
    // the next search cancels the one still running: its answer would be dropped anyway
    pending?.abort();
    pending = new AbortController();
    const { signal } = pending;
    input.value = document.activeElement === input ? input.value : state.q;
    sortSelect.value = state.sort;
    results.setAttribute('aria-busy', 'true');
    if (!last) status.textContent = t('loading', lang);
    renderChips();
    try {
      const data = await fetchApi(apiQuery(state, { limit: LIMIT, scope }), { signal });
      if (mine !== request) return;
      last = data;
      const items = Array.isArray(data.items) ? data.items : [];
      const total = Number(data.total) || 0;
      const limit = Number(data.limit) || LIMIT;
      const pages = totalPages(total, limit);
      if (pages && state.page > pages) {
        go({ ...state, page: pages }, { push: false, focus });
        return;
      }
      status.textContent = resultSummary(total, data.meta?.tookMs, lang, Boolean(data.estimated));
      renderFacets(data);
      renderTable(items);
      renderPager(total, limit);
      renderSource(block, data.meta, lang);
      renderError(block, null);
    } catch (error) {
      if (mine !== request) return;
      // the search does not poll: drop the rows of the previous search, keep filters and chips
      status.textContent = '';
      tableSlot.replaceChildren();
      note.textContent = '';
      pager.replaceChildren();
      if (error.code === 'too-broad') {
        // a sort over too many hits: say so with the API's message, keep filters, offer relevance
        renderError(block, null);
        const box = el('div', 'instrument-search-broad');
        box.setAttribute('role', 'status');
        box.append(el('p', '', t('tooBroad', lang)), el('p', 'data-sub', error.message));
        const relevance = el('button', 'button secondary', t('sortRelevance', lang));
        relevance.type = 'button';
        relevance.addEventListener('click', () => go({ ...state, sort: 'relevance', page: 1 }, { focus: `#${ids.sort}` }));
        box.append(relevance);
        tableSlot.replaceChildren(box);
      } else {
        renderError(block, error, lang, false);
      }
    } finally {
      if (mine === request) {
        results.removeAttribute('aria-busy');
        results.classList.remove('is-waiting');
      }
    }
    if (focus) block.querySelector(focus)?.focus();
  }

  /* events */
  let typing;
  input.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      const q = typedSearch(input.value, state.q);
      if (q !== null) go({ ...state, q, page: 1 }, { push: false });
    }, DEBOUNCE_MS);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearTimeout(typing);
    const q = input.value.trim();
    go({ ...state, q, page: q === state.q ? state.page : 1 });
  });
  sortSelect.addEventListener('change', () => go({ ...state, sort: sortSelect.value, page: 1 }, { focus: `#${ids.sort}` }));
  window.addEventListener('popstate', () => {
    state = parseState(window.location.search);
    input.value = state.q;
    load();
  });

  load();
}
