import { fetchApi, apiUrl } from '../../scripts/api.js';
import {
  readRows, pollWhileVisible, renderError, renderSource, pageLang, localeFor, el,
} from '../../scripts/market.js';
import {
  feedConfig, newsPath, formatStamp, safeUrl, refreshMs, titleTag, rssPath, rssLabel,
} from './feed.js';

/*
 * news-feed — the latest items of public news lists (/api/news, docs/api/README.md): date,
 * title with link, tags, and the source line. Authored rows (key | value), both optional:
 *   source | dbg-press, dbg-ad-hoc, dbg-voting-rights, dbg-regulatory (the IR lists: ad-hoc
 *            announcements, voting rights notifications, other regulatory announcements),
 *            eurex-circulars, eurex-news, feeds (pages of the feed import) or all
 *            (default all: press releases, circulars and the feed import)
 *   limit  | 5 (1-50)
 *   tag    | only items with this tag, e.g. Focus (optional)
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
  const href = safeUrl(item.url);
  if (href) {
    const a = el('a', '', item.title || href);
    a.href = href;
    title.append(a);
  } else {
    title.textContent = item.title || '';
  }
  li.append(title);
  const tags = (item.tags || []).filter(Boolean);
  if (tags.length) {
    const ul = el('ul', 'news-feed-tags');
    tags.forEach((tag) => ul.append(el('li', 'news-feed-tag', tag)));
    li.append(ul);
  }
  return li;
}

export default function decorate(block) {
  const config = feedConfig(readRows(block));
  const lang = pageLang();
  const locale = localeFor(lang);
  const t = LABELS[locale.startsWith('de') ? 'de' : 'en'];
  const before = [...document.querySelectorAll('main :is(h1, h2, h3, h4, h5, h6)')]
    .filter((h) => block.compareDocumentPosition(h) === Node.DOCUMENT_POSITION_PRECEDING);
  const headingTag = titleTag(before.at(-1)?.tagName);
  const list = el('ul', 'news-feed-items');
  list.setAttribute('aria-live', 'polite');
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

  async function load() {
    try {
      const body = await fetchApi(newsPath(config, lang));
      const items = (body.items || []).slice(0, config.limit);
      list.replaceChildren(...(items.length
        ? items.map((item) => renderItem(item, config, locale, t, headingTag))
        : [el('li', 'news-feed-empty', t.empty)]));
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
