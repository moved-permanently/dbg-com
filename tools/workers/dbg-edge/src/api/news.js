/**
 * Latest news from public list pages: Eurex circulars, Eurex news, Deutsche Börse press releases
 * (EN/DE) and, since order 59, the EQS-fed IR lists of www.deutsche-boerse.com (ad-hoc
 * announcements, notifications of major holdings, other regulatory announcements; EN/DE, in the
 * press releases' markup). Optional `tag`: only items with that tag (case-insensitive), before
 * the limit. The pages are server-rendered; the Worker reads them and caches for 10 minutes.
 * Source `feeds`: the pages published by the feed import (IMPORTS), so a fresh import shows
 * within seconds. Since order 111 each item has showcaseUrl: the showcase's own copy of the item
 * on the brand host (a press release imported into dbg-com), where the query index lists it, else
 * null.
 */
import { ApiError, CORS, upstream } from './http.js';
import { berlinToIso } from './eurex.js';
import { decode, isoDate, textOf } from './text.js';
import searchIndex from './search-index.js';
import { brands } from '../origins.js';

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
  // order 147: www's German circulars list has German titles; its German news list English ones,
  // so the news stay the English list
  'eurex-circulars': (lang) => (lang === 'de'
    ? 'https://www.eurex.com/ex-de/ressourcen/rundschreiben'
    : 'https://www.eurex.com/ex-en/find/circulars'),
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

/** the lang of a news request: de or en, en when absent; else 400 (order 151: any was English) */
export function newsLang(url) {
  const lang = url.searchParams.get('lang');
  if (lang === null || lang === '') return 'en';
  if (lang !== 'de' && lang !== 'en') throw new ApiError(400, 'bad-request', 'lang must be de or en');
  return lang;
}

const absolute = (href, base) => new URL(decode(href), base).href;

/** how many entries a www list page says it has ("3,527 results", "3.571 Ergebnisse"), or null */
export function listTotal(html) {
  const m = /class="(?:hits-sl-result-count|result-counter)"[^>]*>\s*([\d.,]+)\s/i.exec(String(html));
  if (!m) return null;
  const n = Number(m[1].replace(/[.,]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** The items of one list page. */
export function parseNews(source, html) {
  if (source === 'eurex-circulars' || source === 'eurex-news') {
    const re = /<a class="teasable-search-result-link[^"]*"\s+href="([^"]+)"[\s\S]*?<p class="search-result-date">([\s\S]*?)<\/p>[\s\S]*?<h2 class="search-result-tagline">([\s\S]*?)<\/h2>[\s\S]*?<h1 class="search-result-description[^"]*">([\s\S]*?)<\/h1>/g;
    return [...html.matchAll(re)].map(([, href, date, tagline, title]) => ({
      source,
      date: isoDate(textOf(date).replace(/^(Release date|Erscheinungsdatum):\s*/i, '')),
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
    const item = link && {
      source,
      date: date ? isoDate(textOf(date[1])) : null,
      title: textOf(link[2]),
      url: absolute(link[1], 'https://www.deutsche-boerse.com/'),
      tags,
    };
    // the IR cards' topic chip and teaser (order 124): voting rights name the topic in a
    // categories line, ad-hoc and other regulatory announcements in their first tag chip
    if (item && IR_PAGES[source]) {
      const categories = /<div class="categories">([\s\S]*?)<\/div>/.exec(hit);
      const subtitle = /<div class="search-hit-subtitle-container">([\s\S]*?)<\/div>\s*<\/div>/.exec(hit);
      item.topic = (categories ? textOf(categories[1]) : tags[0]) || null;
      item.teaser = (subtitle ? textOf(subtitle[1]) : '') || null;
    }
    return item;
  }).filter(Boolean);
}

/**
 * Paging of the IR lists (order 105): www shows 10 hits a page; its list search takes 50
 * (`…!search?query=&hitsPerPage=50&pageNum=N`; 100 falls back to 10). After the first page
 * (which names the search action) up to 6 pages of 50 are read, one at a time with the usual
 * timeouts and the 10-minute upstream cache, until a page is short, an item is older than 3
 * years, 300 items are read or the time budget is used up. A page that fails keeps what was read.
 * Never fewer than the first page's 10 newest, whatever their age.
 * Since order 158 (`whole`): a list whose total www names and that fits the bounds (300 items, 6
 * pages of 50) is read whole, as www shows it, whatever the age of its entries (www's ad-hoc list
 * goes back to 2003: 43 entries, 8 of them newer than 3 years); the 3-year cut applies only to a
 * longer list, or one whose total www does not name.
 */
export const IR_PAGING = {
  perPage: 50, maxItems: 300, years: 3, maxPages: 6, budgetMs: 6000, whole: true,
};

/** whether a list is read whole (order 158): a known total within the bounds of `paging.whole` */
export const wholeList = (total, paging) => Boolean(paging?.whole) && Number.isInteger(total)
  && total <= paging.maxItems && total <= paging.perPage * paging.maxPages;
const WWW_DBG = 'https://www.deutsche-boerse.com';

/**
 * Paging of the press lists (order 114): the group's press releases (de, en), the Eurex circulars
 * and the Eurex news page the same way (www's list search, 50 a page, one page at a time, the same
 * timeouts, upstream cache and time budget), bounded to the last 12 months or 300 items, whichever
 * comes first (measured 1 Dec 2026: about 120 press releases a year in each language, 150
 * circulars, 65 Eurex news). Only when more than the first page's 10 are asked: a widget with 10
 * or fewer still reads the first page alone (its own cache entry, news-cache.js).
 */
export const PRESS_PAGING = {
  perPage: 50, maxItems: 300, months: 12, maxPages: 6, budgetMs: IR_PAGING.budgetMs,
};
export const PRESS_SOURCES = ['dbg-press', 'eurex-circulars', 'eurex-news'];
const PRESS = PRESS_SOURCES;

/**
 * the paging budget of a refresh that runs after the answer was sent (order 121): www's search
 * pages take 1-2.5 s each and some Cloudflare locations reach www slowly, so 6 s (a visitor
 * waiting on a cache miss) ended many refreshes early with 10 of 109; in the background there
 * is time (the Worker may keep working up to 30 s after its answer)
 */
export const BACKGROUND_BUDGET_MS = 20000;
/** what www's first page of a list shows */
export const FIRST_PAGE = 10;

/** the most items /api/news answers for a source: 300 for the IR and the press lists, else 50 */
export const maxLimit = (source) => (IR_PAGES[source] || PRESS.includes(source)
  ? IR_PAGING.maxItems : 50);

/**
 * whether a request reads further www pages: the IR lists always (order 105), a press list when it
 * asks for more than the first page (order 114), source all and the feed imports never
 */
export const readsPages = (source, limit) => Boolean(IR_PAGES[source])
  || (PRESS.includes(source) && Number(limit) > FIRST_PAGE);

/**
 * the search action of a list page under the list's own path (".../2584!search",
 * ".../1720!search"), not the site search; null when the page has none
 */
export function listSearchAction(html, listUrl) {
  const base = `${new URL(listUrl).pathname.replace(/\/+$/, '')}/`;
  const actions = [...String(html).matchAll(/\baction="([^"]+!search)"/g)].map((m) => decode(m[1]));
  return actions.find((a) => a.startsWith(base)) ?? null;
}

/** one page of 50 of a list's search, on the list's host */
export const listPageUrl = (listUrl, action, page) => `${new URL(listUrl).origin}${action}`
  + `?query=&hitsPerPage=${PRESS_PAGING.perPage}&pageNum=${page}`;

/** the list search action of a www IR list page (".../3384616!search"), or null */
export function irSearchAction(html) {
  return /class="hits-sl-header"\s+action="([^"]+!search)"/.exec(String(html))?.[1] ?? null;
}

/** one page of 50 of an IR list's search */
export const irPageUrl = (action, page) => `${WWW_DBG}${action}?query=&hitsPerPage=${
  IR_PAGING.perPage}&pageNum=${page}`;

/**
 * A list read across its pages (the IR lists, since order 114 the press lists, each with its
 * bounds `paging`): { items (newest first, no doubles), partial, pages, total }. The pages of 50
 * come from the search action the first page names under the list's path, on the list's host.
 * fetchPage(url) answers the HTML; the first page's failure is thrown (the last good answer
 * then steps in), a later one ends the paging with what was read (partial).
 */
export async function readPagedList(source, lang, {
  now = Date.now(), fetchPage, clock = Date.now,
  paging = IR_PAGES[source] ? IR_PAGING : PRESS_PAGING, budgetMs = paging.budgetMs,
} = {}) {
  const started = clock();
  const listUrl = LISTS[source](lang);
  const first = await fetchPage(listUrl);
  const firstItems = parseNews(source, first);
  const action = listSearchAction(first, listUrl);
  if (!action) {
    return {
      items: firstItems, partial: true, pages: 1, total: listTotal(first),
    };
  }
  const backDays = paging.years ? paging.years * 365.25 : (paging.months / 12) * 365.25;
  // a list read whole (order 158) has no date cut
  const cutoff = wholeList(listTotal(first), paging) ? ''
    : new Date(now - backDays * 86400000).toISOString().slice(0, 10);
  const seen = new Set();
  const items = [];
  let pages = 1;
  let partial = false;
  for (let p = 0; p < paging.maxPages; p += 1) {
    if (clock() - started > budgetMs) {
      partial = true;
      break;
    }
    let html;
    try {
      // one page at a time: each waits for the one before (polite to www)
      // eslint-disable-next-line no-await-in-loop
      html = await fetchPage(listPageUrl(listUrl, action, p));
    } catch (e) {
      partial = true;
      break;
    }
    pages += 1;
    const got = parseNews(source, html);
    got.forEach((item) => {
      // the 10 newest (what the first page shows) always count, also when older than 3 years
      const old = item.date && item.date < cutoff && items.length >= firstItems.length;
      if (seen.has(item.url) || old) return;
      seen.add(item.url);
      items.push(item);
    });
    const short = got.length < paging.perPage;
    const tooOld = got.some((i) => i.date && i.date < cutoff);
    if (items.length >= paging.maxItems || short || tooOld) break;
  }
  const read = items.length ? items : firstItems;
  return {
    items: read.slice(0, paging.maxItems), partial, pages, total: listTotal(first),
  };
}

/** an IR list read across its pages (order 105): readPagedList with the IR bounds */
export const readIrList = (source, lang, options = {}) => readPagedList(source, lang, {
  ...options, paging: IR_PAGING,
});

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

const WWW_BRANDS = {
  'www.deutsche-boerse.com': 'dbg', 'deutsche-boerse.com': 'dbg', 'www.eurex.com': 'eurex', 'eurex.com': 'eurex',
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * the path a www link gets in the showcase's import (tools/importer/lib/paths.js: each segment
 * lower case, other characters as -, no .html) and its brand: { brand, path }, or null
 */
export function showcasePath(url) {
  let u;
  let pathname;
  try {
    u = new URL(url);
    pathname = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  const brand = WWW_BRANDS[u.hostname.toLowerCase()];
  if (!brand) return null;
  const segments = pathname.replace(/\.html?$/i, '').split('/')
    .map(slug)
    .filter(Boolean);
  return { brand, path: `/${segments.join('/')}` };
}

const SHOWCASE_HOSTS = { dbg: 'deutsche-boerse.goeslive.today', eurex: 'eurex.goeslive.today' };

/** the sources whose items link our copy where there is one (order 203: the circulars plan) */
const LINK_OUR_COPY = new Set(['eurex-circulars']);

/**
 * where a list item links (order 203, `link` of /api/news, the list block and RSS): our copy of a
 * circular where there is one, else the item's own URL (www, or a feed page of ours)
 */
export const itemLink = (item) => (LINK_OUR_COPY.has(item.source) && item.showcaseUrl
  ? item.showcaseUrl : item.url ?? null);

/**
 * the items with showcaseUrl (order 111): on the brand host where `index` ({ dbg, eurex }: Sets of
 * the query indexes' paths) has the item's import path, else null; feed imports are showcase
 * pages already. `hosts`: the brand hosts ({ dbg, eurex }).
 */
export function withShowcaseLinks(items, index, hosts = SHOWCASE_HOSTS) {
  return items.map((item) => {
    if (item.source === 'feeds') return { ...item, showcaseUrl: item.url ?? null, link: item.url ?? null };
    const at = index && showcasePath(item.url);
    const host = at && hosts[at.brand];
    const showcaseUrl = host && index[at.brand]?.has(at.path) ? `https://${host}${at.path}` : null;
    return { ...item, showcaseUrl, link: itemLink({ ...item, showcaseUrl }) };
  });
}

/**
 * order 203d: how long a Worker instance reuses the links' lookup (the query indexes and the
 * plans' copies), for the answers it computes and for each answer it serves from a cache or copy
 */
export const SHOWCASE_MEMO_MS = 60000;

/** the pages the import plans copied and published (one D1 query) */
const PLAN_COPIES = `SELECT 'eurex' AS brand, path FROM circular_pages WHERE state = 'copied'
  UNION ALL SELECT 'dbg' AS brand, path FROM announcement_pages WHERE state = 'copied'`;

/** the plans' copied paths ({ brand, path } rows) by brand: { dbg, eurex }: Sets, lower-cased */
export function planCopyIndex(rows) {
  const index = { dbg: new Set(), eurex: new Set() };
  (rows || []).forEach((r) => index[r.brand]?.add(String(r.path).toLowerCase()));
  return index;
}

async function planCopies(env) {
  if (!env.IMPORTS) return planCopyIndex([]);
  try {
    const { results } = await env.IMPORTS.prepare(PLAN_COPIES).bind().all();
    return planCopyIndex(results);
  } catch {
    return planCopyIndex([]);
  }
}

/**
 * the links' lookup: `index` (a Set of paths for each brand whose query index answered),
 * `plans` (the plans' copies, planCopyIndex) and the brand `hosts`; null when no index answered
 * and the plans have no copies
 */
async function showcaseIndex(url, env) {
  const [found, plans] = await Promise.all([
    searchIndex(new URL('/api/search-index.json', url), env, { dates: false }).catch(() => null),
    planCopies(env),
  ]);
  const missing = found ? found.meta.missing || [] : brands(env).map((b) => b.brand);
  const index = {};
  brands(env).filter((b) => !missing.includes(b.brand)).forEach((b) => {
    index[b.brand] = new Set();
  });
  (found?.body.items || []).forEach((row) => index[row.brand]?.add(String(row.path).toLowerCase()));
  if (!Object.keys(index).length && !plans.dbg.size && !plans.eurex.size) return null;
  const own = Object.fromEntries(brands(env).map((b) => [b.brand, b.host]));
  return { index, plans, hosts: { ...SHOWCASE_HOSTS, ...own } };
}

// per D1 binding (else per env): { at, showcase }; a background refresh's env is a copy of the
// request's, with the same binding
const showcaseMemo = new WeakMap();

/**
 * the links' lookup, kept SHOWCASE_MEMO_MS per Worker instance; a running one is not shared with
 * other requests (its promise settles only while its own request runs)
 */
export async function servedShowcase(url, env = {}) {
  const clock = env.NEWS_CLOCK || Date.now;
  const key = env.IMPORTS && typeof env.IMPORTS === 'object' ? env.IMPORTS : env;
  const now = clock();
  const kept = showcaseMemo.get(key);
  if (kept && now - kept.at < SHOWCASE_MEMO_MS) return kept.showcase;
  const showcase = await showcaseIndex(url, env).catch(() => null);
  showcaseMemo.set(key, { at: now, showcase });
  return showcase;
}

/**
 * an item with the links of the lookup: our copy where the brand's query index or the plans have
 * it, else null; an item of a brand whose index did not answer keeps what it had unless a plan
 * copied it; feed items are ours already
 */
function relinked(item, { index, plans, hosts }) {
  if (item.source === 'feeds') return item;
  const at = showcasePath(item.url);
  const host = at && hosts[at.brand];
  if (!host) return item;
  const listed = index[at.brand];
  const ours = Boolean(plans[at.brand]?.has(at.path) || listed?.has(at.path));
  if (!ours && !listed) return item;
  const showcaseUrl = ours ? `https://${host}${at.path}` : null;
  return { ...item, showcaseUrl, link: itemLink({ ...item, showcaseUrl }) };
}

/**
 * order 203d: a stored /api/news answer (JSON text) with the links of `showcase` (servedShowcase),
 * so a list read before a copy was published links it when served; everything else (meta.asOf,
 * total, more) as stored; the text unchanged without a lookup or a list
 */
export function relinkNews(text, showcase) {
  if (!showcase) return text;
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return text;
  }
  if (!body || !Array.isArray(body.items)) return text;
  return JSON.stringify({ ...body, items: body.items.map((item) => relinked(item, showcase)) });
}

/**
 * GET /api/news?source=eurex-circulars|eurex-news|dbg-press|dbg-ad-hoc|dbg-voting-rights|
 * dbg-regulatory|feeds|all&limit=10&lang=en|de, and an optional &tag=
 */
export async function news(url, env = {}) {
  const source = url.searchParams.get('source') || 'all';
  const lang = newsLang(url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 10, 1), maxLimit(source));
  const tag = (url.searchParams.get('tag') || '').trim().toLowerCase();
  const feedsOn = env.IMPORTS ? ['feeds'] : [];
  const known = [...Object.keys(LISTS), ...feedsOn];
  const sources = source === 'all' ? [...ALL, ...feedsOn] : [source];
  if (!sources.every((s) => known.includes(s))) {
    throw new ApiError(400, 'unknown-source', `source must be one of ${known.join(', ')}, all`);
  }
  let partial = false;
  // each source's items and, where www states it, how many entries the source has (order 108)
  const read = async (s) => {
    if (s === 'feeds') return { items: await feeds(env, limit), total: null };
    // the IR lists always, a press list asked alone for more than its first page (order 114)
    if (IR_PAGES[s] || (sources.length === 1 && readsPages(s, limit))) {
      const r = await readPagedList(s, lang, {
        fetchPage: (u) => upstream(u, 600, { accept: 'text/html' }),
        // a background refresh has more time (news-cache.js, order 121)
        ...(Number(env.NEWS_PAGING_BUDGET_MS)
          ? { budgetMs: Number(env.NEWS_PAGING_BUDGET_MS) } : {}),
      });
      partial ||= r.partial;
      return { items: r.items, total: r.total ?? null };
    }
    const html = await upstream(LISTS[s](lang), 600, { accept: 'text/html' });
    return { items: parseNews(s, html), total: listTotal(html) };
  };
  // the showcase links: one lookup of both query indexes and the plans' copies, alongside the
  // lists (order 111; order 203d: at most once a minute per instance)
  const [lists, showcase] = await Promise.all([
    Promise.all(sources.map(read)), servedShowcase(url, env),
  ]);
  const key = (i) => `${i.date}|${i.time || ''}`;
  const matching = lists.flatMap((l) => l.items)
    .filter((i) => !tag || (i.tags || []).some((t) => t.toLowerCase() === tag))
    .sort((a, b) => key(b).localeCompare(key(a)));
  // every item with showcaseUrl and link, then the links of the lookup (the same as when served)
  const unlinked = withShowcaseLinks(matching.slice(0, limit), null);
  const items = showcase ? unlinked.map((i) => relinked(i, showcase)) : unlinked;
  // total: what the sources have (www's counts), when every source states it and no tag filters;
  // more: entries exist beyond this answer (the limit, www's first page only, the 3-year cap)
  const totalsKnown = !tag && lists.every((l) => l.total !== null);
  const total = totalsKnown ? lists.reduce((s, l) => s + l.total, 0) : null;
  const more = total !== null
    ? total > items.length
    : matching.length > items.length || items.length >= limit;
  return {
    sources,
    body: { items, total, more },
    meta: {
      source: sources.map((s) => CHANNEL.en.names[s]).join(', '),
      asOf: new Date().toISOString(),
      delayMinutes: null,
      mock: items.some((i) => i.source === 'feeds'),
      // an IR list whose paging ended early (a failed page, the time budget): what was read
      ...(partial ? { partial: true } : {}),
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
  const lang = newsLang(url);
  const channel = rssChannel(sources, lang);
  const home = `https://${url.hostname}${channel.path}`;
  const items = body.items.map((i) => {
    const date = new Date(i.time || berlinToIso(`${i.date}T00:00:00`)).toUTCString();
    const tags = (i.tags || []).map((t) => `<category>${xml(t)}</category>`).join('');
    return `<item><title>${xml(i.title)}</title><link>${xml(i.link || i.url)}</link>`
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
