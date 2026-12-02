/**
 * GET /api/search (order 128): full-text search over the published pages of both brands, ranked
 * by the site search block's own code (blocks/site-search/search.js, imported here: the site and
 * the API cannot drift apart). Reads the same query indexes the block reads (search-index.js,
 * through the Worker's fetch cache, 30 s) and the language maps of both sites (the German and
 * English twins of a page, 5 minutes; Eurex's since order 138); no request to www. Answers one
 * page of results with the total, the facet counts and the time of the index used. Tests:
 * test/api-search.test.mjs.
 */
// the site search block's own core (no DOM): one ranking for the site and the API (order 128)
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import {
  TYPES, DATES, SORTS, prepare, languageView, twinMap, search, entryLang, terms, resultUrl,
  queryForms, snippet,
} from '../../../../../blocks/site-search/search.js';
/* eslint-enable import/no-relative-packages */
import { ApiError } from './errors.js';
import { isOwnKey } from './own-key.js';
import searchIndex from './search-index.js';
import {
  bodyHits, pageBodies, corpusFor, corpusHits,
} from '../page-text.js';
import { outbound } from '../outbound.js';
import { brands as brandsOf } from '../origins.js';

export const SEARCH_LIMITS = {
  minLength: 2, maxLength: 100, maxWords: 8, maxLimit: 50, maxOffset: 500,
};
const INVISIBLE = /[\p{Cc}\p{Cf}]/u;
const bad = (message) => new ApiError(400, 'bad-request', message);
const whole = (value) => (/^\d{1,4}$/.test(value) ? Number(value) : NaN);

/** the parameters of a search, normalised; a 400 for anything the search cannot answer */
export function searchQuery(url) {
  const p = url.searchParams;
  const L = SEARCH_LIMITS;
  const raw = p.get('q') || '';
  const q = raw.trim().replace(/\s+/g, ' ');
  if (!q) throw bad('q is required: the words to search for');
  if (q.length > L.maxLength) throw bad(`q is longer than ${L.maxLength} characters`);
  if (INVISIBLE.test(raw)) throw bad('q has control or invisible characters');
  if ((q.match(/[\p{L}\p{N}]/gu) || []).length < L.minLength) throw bad(`q needs at least ${L.minLength} letters or digits`);
  if (terms(q).length > L.maxWords) throw bad(`q has more than ${L.maxWords} words`);
  const brand = p.get('brand');
  if (brand && !['dbg', 'eurex', 'both'].includes(brand)) throw bad('brand must be dbg, eurex or both');
  const lang = p.get('lang');
  if (lang && !['de', 'en'].includes(lang)) throw bad('lang must be de or en');
  const limit = p.has('limit') ? whole(p.get('limit')) : 10;
  if (!(limit >= 1 && limit <= L.maxLimit)) throw bad(`limit must be 1 to ${L.maxLimit}`);
  const offset = p.has('offset') ? whole(p.get('offset')) : 0;
  if (!(offset >= 0 && offset <= L.maxOffset)) throw bad(`offset must be 0 to ${L.maxOffset}`);
  const types = p.getAll('type');
  if (types.some((t) => !TYPES.includes(t))) throw bad(`type must be ${TYPES.join(', ')}`);
  const date = p.get('date') || '';
  if (date && !isOwnKey(DATES, date)) throw bad(`date must be ${Object.keys(DATES).join(', ')}`);
  const sort = p.get('sort') || 'relevance';
  if (!SORTS.includes(sort)) throw bad(`sort must be ${SORTS.join(' or ')}`);
  return {
    q, brands: brand && brand !== 'both' ? [brand] : [], lang: lang || null, limit, offset, types, date, sort,
  };
}

/**
 * the language maps of both brands (twins: the group's, and since order 138 Eurex's for /ex-de);
 * their paths never overlap, so one list; a map that does not answer adds none
 */
async function languageRows(env) {
  const lists = await Promise.all(brandsOf(env).map(async (site) => {
    try {
      const resp = await outbound(`https://${site.origin}/language-map.json`, {
        cf: { cacheTtlByStatus: { '200-299': 300, '300-599': 0 }, cacheEverything: true },
      });
      return resp.ok ? (await resp.json()).data || [] : [];
    } catch {
      return [];
    }
  }));
  return lists.flat();
}

const absolute = (path, pageUrl) => {
  if (!path) return null;
  try {
    return new URL(path, pageUrl).href;
  } catch {
    return null;
  }
};

function hit(entry, snip = null) {
  const { item } = entry;
  const url = resultUrl(item);
  return {
    path: item.path,
    url,
    title: item.title || null,
    description: item.description || null,
    brand: entry.brand,
    lang: entryLang(item) || null,
    image: absolute(item.image, url),
    type: entry.type,
    date: entry.date ? new Date(entry.date * 1000).toISOString() : null,
    other: Boolean(entry.other),
    // order 154: the text around the first body hit, for a result found in the page's text
    snippet: snip,
  };
}

/** GET /api/search?q=&brand=dbg|eurex|both&lang=de|en&limit=&offset=[&type=&date=&sort=] */
export async function siteSearch(url, env, ctx = null) {
  const query = searchQuery(url);
  const [index, rows] = await Promise.all([
    searchIndex(new URL('/api/search-index.json', url), env),
    query.lang ? languageRows(env) : Promise.resolve([]),
  ]);
  const items = index.body.items || [];
  const prepared = prepare(items);
  const entries = query.lang ? languageView(prepared, query.lang, twinMap(rows)) : prepared;
  // order 154: the words in the pages' text (the Worker's full-text table), one D1 batch
  const { words, forms } = queryForms(entries, query.q, query.lang);
  // the isolate's copy of the texts when it has one (no D1 round trip), else the FTS5 table
  const corpus = await corpusFor(env, ctx);
  const body = corpus
    ? { hits: corpusHits(corpus, words, forms), pages: corpus.pages }
    : await bodyHits(env, words, forms);
  const result = search(entries, {
    forms,
    bodyHits: body.hits,
    q: query.q,
    brands: query.brands,
    types: query.types,
    date: query.date,
    sort: query.sort,
    // the German forms (order 153) for a German search; English as before
    lang: query.lang,
  });
  const shown = result.items.slice(query.offset, query.offset + query.limit);
  const bodyPaths = shown.filter((x) => x.body).map((x) => x.entry.item.path);
  const texts = corpus
    ? Object.fromEntries(bodyPaths.map((p) => [p, corpus.byPath.get(p)?.body || '']))
    : await pageBodies(env, bodyPaths);
  return {
    body: {
      q: query.q,
      total: result.total,
      offset: query.offset,
      limit: query.limit,
      items: shown.map((x) => hit(
        x.entry,
        x.body ? snippet(texts[x.entry.item.path], result.words) : null,
      )),
      facets: result.facets,
      index: {
        asOf: index.meta.asOf,
        pages: items.length,
        // pages whose text is in the full-text table (order 154)
        bodyPages: body.pages,
        ...(index.meta.missing ? { missing: index.meta.missing } : {}),
      },
    },
    meta: {
      source: 'Query indexes of the brand sites, ranked as the site search', asOf: index.meta.asOf, delayMinutes: null, mock: false,
    },
    maxAge: 60,
  };
}
