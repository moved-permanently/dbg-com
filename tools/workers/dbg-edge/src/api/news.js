/**
 * Latest news from public list pages: Eurex circulars, Eurex news, Deutsche Börse press releases
 * (EN/DE) and, since order 59, the EQS-fed IR lists of www.deutsche-boerse.com (ad-hoc
 * announcements, notifications of major holdings, other regulatory announcements; EN/DE, in the
 * press releases' markup). Optional `tag`: only items with that tag (case-insensitive), before
 * the limit. The pages are server-rendered; the Worker reads them and caches for 10 minutes.
 * Source `feeds`: the pages published by the feed import (IMPORTS), so a fresh import shows
 * within seconds.
 */
import { ApiError, CORS, upstream } from './http.js';
import { berlinToIso } from './eurex.js';
import { decode, isoDate, textOf } from './text.js';

// the IR list pages: the same paths on www and, since 1 Dec 2026, on the showcase
const IR_DE = '/dbg-de/investor-relations/mitteilungen-und-services';
const IR_EN = '/dbg-en/investor-relations/announcements-and-services';
const IR_PAGES = {
  'dbg-ad-hoc': ['ad-hoc-meldungen', 'ad-hoc-announcements'],
  'dbg-voting-rights': ['stimmrechtsmitteilungen', 'notifications-of-major-holdings'],
  'dbg-regulatory': ['sonstige-regulatorische-meldungen', 'other-regulatory-announcements'],
};
/** the path of an IR source's list page in `lang` (de | en), or null for other sources */
const irPath = (source, lang) => {
  const pages = IR_PAGES[source];
  if (!pages) return null;
  return lang === 'de' ? `${IR_DE}/${pages[0]}` : `${IR_EN}/${pages[1]}`;
};

const LISTS = {
  'eurex-circulars': () => 'https://www.eurex.com/ex-en/find/circulars',
  'eurex-news': () => 'https://www.eurex.com/ex-en/find/news-center/news',
  'dbg-press': (lang) => (lang === 'de'
    ? 'https://www.deutsche-boerse.com/dbg-de/media/news-stories/media-releases'
    : 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases'),
  ...Object.fromEntries(Object.keys(IR_PAGES)
    .map((source) => [source, (lang) => `https://www.deutsche-boerse.com${irPath(source, lang)}`])),
};

/** the upstream list page of a news source (the status probes read it, order 104) */
export const newsSourceUrl = (source, lang = 'en') => LISTS[source]?.(lang) ?? null;

/** what source=all reads: the lists it always read (the Eurex news came later and stay out) */
const ALL = ['eurex-circulars', 'dbg-press'];

const absolute = (href, base) => new URL(decode(href), base).href;

/** The items of one list page. */
export function parseNews(source, html) {
  if (source === 'eurex-circulars' || source === 'eurex-news') {
    const re = /<a class="teasable-search-result-link[^"]*"\s+href="([^"]+)"[\s\S]*?<p class="search-result-date">([\s\S]*?)<\/p>[\s\S]*?<h2 class="search-result-tagline">([\s\S]*?)<\/h2>[\s\S]*?<h1 class="search-result-description[^"]*">([\s\S]*?)<\/h1>/g;
    return [...html.matchAll(re)].map(([, href, date, tagline, title]) => ({
      source,
      date: isoDate(textOf(date).replace(/^Release date:\s*/i, '')),
      title: textOf(title),
      url: absolute(href, 'https://www.eurex.com/'),
      tags: textOf(tagline).split('|').map((t) => t.trim()).filter((t) => t && !['Circulars', 'Eurex'].includes(t)),
    }));
  }
  const hits = html.split('<div class="search-result-hit">').slice(1);
  return hits.map((hit) => {
    const date = /<p class="search-hit-teaser-date">([\s\S]*?)<\/p>/.exec(hit);
    const link = /<a class="search-hit-download-title" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(hit);
    const tags = [...hit.matchAll(/<p class="tag-list__item__link"[^>]*>([\s\S]*?)<\/p>/g)].map(([, t]) => textOf(t));
    return link && {
      source,
      date: date ? isoDate(textOf(date[1])) : null,
      title: textOf(link[2]),
      url: absolute(link[1], 'https://www.deutsche-boerse.com/'),
      tags,
    };
  }).filter(Boolean);
}

const berlinDay = (iso) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(iso));

/** The pages the feed import published, newest first, one item per page. */
async function feeds(env, limit) {
  const { results } = await env.IMPORTS.prepare(`SELECT feed, url, title, MAX(at) AS at FROM runs
    WHERE ok = 1 AND feed IN ('eqs', 'figures') GROUP BY path ORDER BY at DESC LIMIT ?`).bind(limit).all();
  return results.map((r) => ({
    source: 'feeds',
    date: berlinDay(r.at),
    time: r.at,
    title: r.title,
    url: r.url,
    tags: ['Demo-Feed', r.feed === 'eqs' ? 'Mitteilung' : 'Monatszahlen'],
  }));
}

/** the source names per language (meta.source uses the English ones) */
const CHANNEL = {
  de: {
    names: {
      'eurex-circulars': 'Eurex-Rundschreiben',
      'eurex-news': 'Eurex-News',
      'dbg-press': 'Pressemitteilungen der Deutsche Börse',
      'dbg-ad-hoc': 'Ad-hoc-Meldungen der Deutsche Börse',
      'dbg-voting-rights': 'Stimmrechtsmitteilungen der Deutsche Börse',
      'dbg-regulatory': 'Sonstige regulatorische Meldungen der Deutsche Börse',
      feeds: 'Importe aus dem Demo-Feed',
    },
    description: 'Meldungen des Showcase der Deutsche Börse Group (Demo, kein offizieller Kanal)',
    language: 'de-DE',
    path: '/dbg-de/media',
  },
  en: {
    names: {
      'eurex-circulars': 'Eurex circulars',
      'eurex-news': 'Eurex news',
      'dbg-press': 'Deutsche Börse press releases',
      'dbg-ad-hoc': 'Deutsche Börse ad-hoc announcements',
      'dbg-voting-rights': 'Deutsche Börse notifications of major holdings',
      'dbg-regulatory': 'Deutsche Börse other regulatory announcements',
      feeds: 'Demo feed imports',
    },
    description: 'News of the Deutsche Börse Group showcase (demo, not an official channel)',
    language: 'en',
    path: '/dbg-en/media',
  },
};

/**
 * GET /api/news?source=eurex-circulars|eurex-news|dbg-press|dbg-ad-hoc|dbg-voting-rights|
 * dbg-regulatory|feeds|all&limit=10&lang=en|de, and an optional &tag=
 */
export async function news(url, env = {}) {
  const source = url.searchParams.get('source') || 'all';
  const lang = url.searchParams.get('lang') === 'de' ? 'de' : 'en';
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 10, 1), 50);
  const tag = (url.searchParams.get('tag') || '').trim().toLowerCase();
  const feedsOn = env.IMPORTS ? ['feeds'] : [];
  const known = [...Object.keys(LISTS), ...feedsOn];
  const sources = source === 'all' ? [...ALL, ...feedsOn] : [source];
  if (!sources.every((s) => known.includes(s))) {
    throw new ApiError(400, 'unknown-source', `source must be one of ${known.join(', ')}, all`);
  }
  const read = async (s) => (s === 'feeds'
    ? feeds(env, limit)
    : parseNews(s, await upstream(LISTS[s](lang), 600, { accept: 'text/html' })));
  const lists = await Promise.all(sources.map(read));
  const key = (i) => `${i.date}|${i.time || ''}`;
  const items = lists.flat()
    .filter((i) => !tag || (i.tags || []).some((t) => t.toLowerCase() === tag))
    .sort((a, b) => key(b).localeCompare(key(a))).slice(0, limit);
  return {
    sources,
    body: { items },
    meta: {
      source: sources.map((s) => CHANNEL.en.names[s]).join(', '),
      asOf: new Date().toISOString(),
      delayMinutes: null,
      mock: items.some((i) => i.source === 'feeds'),
    },
    maxAge: sources.includes('feeds') ? 15 : 300,
  };
}

const ENTITIES = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
};
const xml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

/**
 * The RSS channel of `sources` in `lang` (de | en): { title, description, language, path }; the
 * path of one IR source is its list page on the showcase, of any other feed the media page
 */
export function rssChannel(sources, lang) {
  const c = lang === 'de' ? CHANNEL.de : CHANNEL.en;
  return {
    title: sources.map((s) => c.names[s] || s).join(', '),
    description: c.description,
    language: c.language,
    path: (sources.length === 1 && irPath(sources[0], lang === 'de' ? 'de' : 'en')) || c.path,
  };
}

/** GET /api/news.rss: the same items as RSS 2.0 (same parameters as /api/news). */
export async function newsRss(url, env = {}) {
  const {
    body, meta, maxAge, sources,
  } = await news(url, env);
  const lang = url.searchParams.get('lang') === 'de' ? 'de' : 'en';
  const channel = rssChannel(sources, lang);
  const home = `https://${url.hostname}${channel.path}`;
  const items = body.items.map((i) => {
    const date = new Date(i.time || berlinToIso(`${i.date}T00:00:00`)).toUTCString();
    const tags = (i.tags || []).map((t) => `<category>${xml(t)}</category>`).join('');
    return `<item><title>${xml(i.title)}</title><link>${xml(i.url)}</link>`
      + `<guid isPermaLink="true">${xml(i.url)}</guid><pubDate>${date}</pubDate>${tags}</item>`;
  });
  const rss = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>'
    + `<title>${xml(channel.title)}</title><link>${home}</link>`
    + `<description>${xml(channel.description)}</description><language>${channel.language}</language>`
    + `<lastBuildDate>${new Date(meta.asOf).toUTCString()}</lastBuildDate>${items.join('')}</channel></rss>\n`;
  return new Response(rss, {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': `public, max-age=${maxAge}`,
      'x-robots-tag': 'noindex, nofollow',
      ...CORS,
    },
  });
}
