import { fetchApi, apiUrl } from '../../scripts/api.js';
import { takeNews } from '../../scripts/news-prefetch.js';
import {
  readRows, pollWhileVisible, renderError, renderSource, pageLang, localeFor, el,
} from '../../scripts/market.js';
import {
  feedConfig, formatStamp, safeUrl, refreshMs, titleTag, rssPath, rssLabel,
  cardTopic, cardTeaser, requestPath,
} from './feed.js';
import {
  searchOption, listState, listSearch, filterItems, pageSlice, pagerItems, countLabel, listLabels,
  sortItems, PER_PAGE,
} from './list.js';

/*
 * news-feed — the latest items of public news lists (/api/news, docs/api/README.md): date,
 * title with link, tags, and the source line. Authored rows (key | value), both optional:
 *   source | dbg-press, dbg-ad-hoc, dbg-voting-rights, dbg-regulatory (the IR lists: ad-hoc
 *            announcements, voting rights notifications, other regulatory announcements),
 *            eurex-circulars, eurex-news, feeds (pages of the feed import) or all
 *            (default all: press releases, circulars and the feed import)
 *   limit  | 5 (1-50)
 *   tag    | only items with this tag, e.g. Focus (optional)
 *   search | on: www's search field, result count and pages (the IR lists); pages: the count and
 *            pages without the field. With it, limit is the number of items per page (order 101,
 *            ./list.js, README.md)
 * Refreshes every 10 minutes (feeds: every 20 s) while the tab is visible; on an error the last
 * items stay.
 */

const LABELS = {
  de: {
    empty: 'Zurzeit keine Meldungen.',
    'dbg-press': 'Pressemitteilung',
    'dbg-ad-hoc': 'Ad-hoc-Meldung',
    'dbg-voting-rights': 'Stimmrechtsmitteilung',
    'dbg-regulatory': 'Regulatorische Meldung',
    'eurex-circulars': 'Eurex-Rundschreiben',
    'eurex-news': 'Eurex-News',
    feeds: 'Feed-Import',
  },
  en: {
    empty: 'No news right now.',
    'dbg-press': 'Press release',
    'dbg-ad-hoc': 'Ad-hoc announcement',
    'dbg-voting-rights': 'Notification of major holdings',
    'dbg-regulatory': 'Regulatory announcement',
    'eurex-circulars': 'Eurex circular',
    'eurex-news': 'Eurex news',
    feeds: 'Feed import',
  },
};

function renderItem(item, config, locale, t, headingTag) {
  const li = el('li', `news-feed-item source-${item.source || 'other'}`);
  const meta = el('p', 'news-feed-meta');
  if (item.date || item.time) {
    const time = el('time', 'news-feed-date', formatStamp(item, locale));
    time.setAttribute('datetime', item.time || item.date);
    meta.append(time);
  }
  if (config.source === 'all' && t[item.source]) meta.append(el('span', 'news-feed-source', t[item.source]));
  if (meta.children.length) li.append(meta);
  const title = el(headingTag, 'news-feed-title');
  // order 203: our copy of a circular where there is one (link), else www
  const href = safeUrl(item.link || item.url);
  if (href) {
    const a = el('a', '', item.title || href);
    a.href = href;
    title.append(a);
  } else {
    title.textContent = item.title || '';
  }
  li.append(title);
  // variant results (the group's IR and release lists, order 127): www's topic and teaser — tags
  // as chips, a topic without tags as a plain line (voting rights), the teaser under the title
  const { chips, line } = config.results
    ? cardTopic(item) : { chips: (item.tags || []).filter(Boolean), line: null };
  if (chips.length) {
    const ul = el('ul', 'news-feed-tags');
    chips.forEach((tag) => ul.append(el('li', 'news-feed-tag', tag)));
    li.append(ul);
  }
  if (line) li.append(el('p', 'news-feed-topic', line));
  const teaser = config.results ? cardTeaser(item) : null;
  if (teaser) li.append(el('p', 'news-feed-teaser', teaser));
  return li;
}

/** option search: the field, the count and the pages over the feed's items, state in the URL */
function searchList(block, list, { mode, size, lang }, render) {
  const l = listLabels(lang);
  const state = listState(window.location.search, size);
  let items = [];
  let total = null;
  const count = el('p', 'news-feed-count');
  count.setAttribute('aria-live', 'polite');
  count.setAttribute('aria-atomic', 'true');
  count.tabIndex = -1;
  const pager = el('nav', 'news-feed-pager');
  pager.setAttribute('aria-label', l.pages);
  // the pages again under the list, as on www (order 155; the only pager on phones)
  const pagerEnd = el('nav', 'news-feed-pager news-feed-pager-end');
  pagerEnd.setAttribute('aria-label', l.pagesEnd);
  // www's choices beside the count (order 155): entries per page and the sort order
  const choice = (name, label, options, value) => {
    const wrap = el('div', `news-feed-choice news-feed-${name}`);
    const id = `news-feed-${name}-${Math.random().toString(36).slice(2, 7)}`;
    const lab = el('label', 'news-feed-choice-label', label);
    lab.htmlFor = id;
    const select = el('select', 'news-feed-select');
    select.id = id;
    options.forEach(([v, text]) => {
      const o = el('option', '', text);
      o.value = String(v);
      o.selected = String(v) === String(value);
      select.append(o);
    });
    wrap.append(lab, select);
    return { wrap, select };
  };
  const per = choice('per', l.perPage, [...new Set([size, ...PER_PAGE])].sort((a, b) => a - b).map((n) => [n, String(n)]), state.per);
  const sort = choice('sort', l.sortBy, ['date-asc', 'date-desc', 'title-asc', 'title-desc'].map((k) => [k, l.sorts[k]]), state.sort);
  const choices = el('div', 'news-feed-choices');
  choices.append(per.wrap, sort.wrap);
  const head = el('div', 'news-feed-head');
  head.append(count, choices, pager);
  const parts = [head];
  let input;
  if (mode === 'on') {
    const form = el('form', 'news-feed-search');
    form.setAttribute('role', 'search');
    const id = `news-feed-q-${Math.random().toString(36).slice(2, 7)}`;
    const label = el('label', 'news-feed-search-label', l.field);
    label.htmlFor = id;
    input = el('input', 'news-feed-search-input');
    Object.assign(input, {
      id, type: 'search', name: 'q', value: state.q, placeholder: l.placeholder, autocomplete: 'off',
    });
    const submit = el('button', 'button primary news-feed-search-submit', l.search);
    submit.type = 'submit';
    const reset = el('button', 'news-feed-search-reset', l.reset);
    reset.type = 'button';
    reset.prepend(el('i', 'icon icon-close'));
    reset.firstChild.setAttribute('aria-hidden', 'true');
    const actions = el('div', 'news-feed-search-actions');
    actions.append(submit, reset);
    const field = el('div', 'news-feed-search-field');
    const lens = el('i', 'icon icon-search');
    lens.setAttribute('aria-hidden', 'true');
    field.append(lens, input);
    form.append(label, field, actions);
    parts.unshift(form);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.q = input.value.trim();
      state.page = 1;
      // eslint-disable-next-line no-use-before-define
      show();
    });
    reset.addEventListener('click', () => {
      input.value = '';
      state.q = '';
      state.page = 1;
      // eslint-disable-next-line no-use-before-define
      show();
      input.focus();
    });
  }
  block.prepend(...parts);
  list.after(pagerEnd);

  const pageButton = (text, page, attrs = {}) => {
    const b = el('button', 'news-feed-page', text);
    b.type = 'button';
    Object.entries(attrs).forEach(([k, v]) => b.setAttribute(k, v));
    b.addEventListener('click', () => {
      state.page = page;
      // eslint-disable-next-line no-use-before-define
      show();
      count.focus();
    });
    return b;
  };

  function show() {
    const found = sortItems(filterItems(items, state.q), state.sort);
    const slice = pageSlice(found.length, state.page, state.per);
    state.page = slice.page;
    render(found.slice(slice.start, slice.end), found.length ? '' : l.none);
    // without a search term, the www total beside the items the list holds (order 117)
    count.textContent = countLabel(found.length, lang, state.q ? null : total);
    // the page for screen readers, read with the count after a page change (order 155)
    if (slice.pages > 1) count.append(el('span', 'news-feed-sr', ` – ${l.page(slice.page)} ${l.of} ${slice.pages}`));
    const navItems = () => {
      const nav = [];
      if (slice.pages <= 1) return nav;
      if (slice.page > 1) nav.push(pageButton('‹', slice.page - 1, { 'aria-label': l.previous }));
      pagerItems(slice.page, slice.pages).forEach((n) => {
        if (n === '…') nav.push(el('span', 'news-feed-page-gap', '…'));
        else nav.push(pageButton(String(n), n, n === slice.page ? { 'aria-current': 'page', 'aria-label': l.page(n) } : { 'aria-label': l.page(n) }));
      });
      if (slice.page < slice.pages) nav.push(pageButton('›', slice.page + 1, { 'aria-label': l.next }));
      return nav;
    };
    [pager, pagerEnd].forEach((p) => {
      const nav = navItems();
      p.replaceChildren(...nav);
      p.hidden = !nav.length;
    });
    const search = listSearch(state, window.location.search, size);
    if (search !== window.location.search) {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${window.location.hash}`);
    }
  }

  per.select.addEventListener('change', () => {
    state.per = Number(per.select.value);
    state.page = 1;
    show();
  });
  sort.select.addEventListener('change', () => {
    state.sort = sort.select.value;
    state.page = 1;
    show();
  });

  return (next, all) => {
    items = next;
    total = Number.isFinite(all) ? all : null;
    show();
  };
}

export default function decorate(block) {
  const rows = readRows(block);
  // variant results: www's IR list cards with their topic and teaser (renderItem)
  const config = { ...feedConfig(rows), results: block.classList.contains('results') };
  const mode = searchOption(rows.search);
  const lang = pageLang();
  const locale = localeFor(lang);
  const t = LABELS[locale.startsWith('de') ? 'de' : 'en'];
  const before = [...document.querySelectorAll('main :is(h1, h2, h3, h4, h5, h6)')]
    .filter((h) => block.compareDocumentPosition(h) === Node.DOCUMENT_POSITION_PRECEDING);
  const headingTag = titleTag(before.at(-1)?.tagName);
  const list = el('ul', 'news-feed-items');
  // with the search option the count is announced instead of the whole list
  if (!mode) list.setAttribute('aria-live', 'polite');
  // the same news as RSS in the page language: a visible link, and one in the head for feed readers
  const feedUrl = apiUrl(rssPath(config, lang));
  const rss = el('p', 'news-feed-rss');
  const rssLink = el('a', '', rssLabel(lang));
  rssLink.href = feedUrl;
  rss.append(rssLink);
  // the final height is reserved while /api/news answers (news-feed.css): the list's rows, then
  // the RSS link and an empty source line that renderSource fills, so nothing below moves
  block.style.setProperty('--news-feed-limit', String(config.limit));
  block.append(list, rss, el('p', 'data-source'));
  if (!document.head.querySelector('link[rel="alternate"][type="application/rss+xml"]')) {
    const alt = document.createElement('link');
    Object.assign(alt, {
      rel: 'alternate', type: 'application/rss+xml', href: feedUrl, title: rssLabel(lang),
    });
    document.head.append(alt);
  }
  block.dataset.source = config.source;
  let hasData = false;
  const renderList = (items, empty) => list.replaceChildren(...(items.length
    ? items.map((item) => renderItem(item, config, locale, t, headingTag))
    : [el('li', 'news-feed-empty', empty || t.empty)]));
  // option search: up to 300 items from the IR and press feeds (50 from others), limit of them
  // per page
  const setItems = mode
    ? searchList(block, list, { mode, size: config.limit, lang }, renderList)
    : null;
  const path = requestPath(rows, lang);
  // the first answer comes from the page script's early request (scripts/news-prefetch.js) when
  // there is one; refreshes and a failed early request ask the API
  let first = takeNews(path);

  async function load() {
    try {
      const early = first;
      first = null;
      const body = await (early ? early.catch(() => fetchApi(path)) : fetchApi(path));
      if (setItems) setItems(body.items || [], body.total);
      else renderList((body.items || []).slice(0, config.limit));
      hasData = true;
      renderError(block, null);
      renderSource(block, body.meta, lang);
    } catch (e) {
      renderError(block, e, lang, hasData);
    }
  }

  load();
  pollWhileVisible(load, refreshMs(config.source));
}
