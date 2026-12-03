/**
 * news-feed core, no DOM: authored config, the /api/news request and date formatting.
 * Unit tests: test/news-feed.test.mjs.
 */
import { searchOption } from './list.js';

// dbg-ad-hoc, dbg-voting-rights, dbg-regulatory: the IR announcement lists (order 59)
export const SOURCES = ['dbg-press', 'dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory', 'eurex-circulars',
  'eurex-news', 'feeds', 'all'];
export const REFRESH_MS = 10 * 60 * 1000;
/** feeds: pages the feed import published; the Worker caches them 15 s */
export const FEEDS_REFRESH_MS = 20 * 1000;

/** how often a source refreshes while the tab is visible */
export const refreshMs = (source) => (source === 'feeds' ? FEEDS_REFRESH_MS : REFRESH_MS);

/**
 * { source, limit[, tag] } from the block's key | value rows; source "all", limit 5 by default;
 * tag (optional): only items with that tag, e.g. Focus
 */
export function feedConfig(rows = {}) {
  const source = String(rows.source || '').trim().toLowerCase();
  const limit = parseInt(rows.limit, 10);
  const tag = String(rows.tag || '').trim();
  return {
    source: SOURCES.includes(source) ? source : 'all',
    limit: Number.isNaN(limit) ? 5 : Math.min(Math.max(limit, 1), 50),
    ...(tag ? { tag } : {}),
  };
}

/**
 * how many items the search option asks for (order 105): the IR lists answer up to 300 (www's
 * further list pages, the last 3 years), and since dbg-edge order 114 the press sources too (the
 * last 12 months, at most 300; order 117); every other source up to 50
 */
const PAGED_SOURCES = ['dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory', 'dbg-press', 'eurex-circulars', 'eurex-news'];
export const searchLimit = (source) => (PAGED_SOURCES.includes(source) ? 300 : 50);

/** the /api/news path for a config in the page language (de or en) */
export function newsPath({ source, limit, tag }, lang = 'de') {
  const params = new URLSearchParams({ source, limit: String(limit), lang: String(lang).startsWith('de') ? 'de' : 'en' });
  if (tag) params.set('tag', tag);
  return `/api/news?${params}`;
}

/**
 * the /api/news path a block asks first, from its authored rows: its limit, or with the search
 * option the whole list it pages over (searchLimit). The page script starts this request before
 * the block's code has loaded (scripts/news-prefetch.js, order 177). Tests:
 * test/news-feed-request.test.mjs.
 */
export function requestPath(rows = {}, lang = 'de') {
  const config = feedConfig(rows);
  const paged = searchOption(rows.search);
  return newsPath(paged ? { ...config, limit: searchLimit(config.source) } : config, lang);
}

const isGerman = (lang) => String(lang || '').toLowerCase().startsWith('de');

/** the RSS feed of a config in the page language (de or en) */
export function rssPath({ source, tag }, lang = 'de') {
  const params = new URLSearchParams({ source, lang: isGerman(lang) ? 'de' : 'en' });
  if (tag) params.set('tag', tag);
  return `/api/news.rss?${params}`;
}

/** the name of the feed link in the page language */
export const rssLabel = (lang) => (isGerman(lang) ? 'RSS-Feed dieser Meldungen' : 'RSS feed of this news');

/** "30.11.2026" / "30 Nov 2026" for a YYYY-MM-DD day, read as a calendar day (no UTC shift) */
export function formatDay(day, locale) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  if (!m) return day || '';
  const de = locale.startsWith('de');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(locale, {
    day: de ? '2-digit' : 'numeric', month: de ? '2-digit' : 'short', year: 'numeric',
  });
}

/** "30.11.2026, 19:56" for an item with an ISO time (visitor's zone), else its calendar day */
export function formatStamp(item = {}, locale = 'de-DE', timeZone = undefined) {
  const at = item.time ? new Date(item.time) : null;
  if (!at || Number.isNaN(at.getTime())) return formatDay(item.date, locale);
  const de = locale.startsWith('de');
  return at.toLocaleString(locale, {
    day: de ? '2-digit' : 'numeric',
    month: de ? '2-digit' : 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
}

/** the link if it is http(s), else '' */
export const safeUrl = (url) => (/^https?:\/\//i.test(url || '') ? url : '');

/** Heading tag for the item titles: one level below the last heading before the feed (h2-h6). */
export function titleTag(lastHeading) {
  const level = Number(String(lastHeading || '').replace(/^h/i, '')) || 1;
  return `h${Math.min(6, Math.max(2, level + 1))}`;
}

/**
 * an IR list card's topic (variant results, order 127): an item's tags are www's chips; an item
 * with only a topic (voting rights) gets www's plain categories line instead
 * @returns {{chips: string[], line: string|null}}
 */
export function cardTopic(item) {
  const chips = ((item && item.tags) || []).map((t) => String(t || '').trim()).filter(Boolean);
  const topic = String((item && item.topic) || '').trim();
  return { chips, line: !chips.length && topic ? topic : null };
}

/** an IR list card's teaser under the title (order 127): the text, or null when there is none */
export function cardTeaser(item) {
  const text = String((item && item.teaser) || '').replace(/\s+/g, ' ').trim();
  return text || null;
}
