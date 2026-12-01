/**
 * The schema of POST/GET /api/graphql (order 84) and its resolvers. Read-only, over the data the
 * showcase already serves: every resolver calls an existing route in-process (`call(path)`:
 * /api/search-index.json, /api/news, /api/instruments/search), so that route's caching, last good
 * answer and limits apply as they are. Since order 91 the schema is SDL built by graphql-js.
 * Unit tests: test/dbg-edge-graphql.test.mjs, test/dbg-edge-graphql-js.test.mjs.
 */

import { buildSchema } from 'graphql';

/**
 * The schema in SDL (order 91: built by graphql-js, the reference implementation). `@max` on an
 * argument is the largest value a query may give (the validation rules in graphql.js check it);
 * a root field with a `limit` costs 1 plus its limit.
 */
export const SCHEMA_SDL = `"""The largest value of an argument; larger values are refused before anything runs."""
directive @max(value: Int!) on ARGUMENT_DEFINITION

"""Read-only access to the pages, news and instruments of the showcase."""
type Query {
  """Pages of the query indexes of both brands, newest first."""
  pages(
    brand: Brand
    lang: Lang
    """page, news, press release, circular"""
    type: String
    """words in title, description or path"""
    query: String
    limit: Int = 20 @max(value: 100)
    offset: Int = 0 @max(value: 10000)
  ): PageList
  """One page by its path."""
  page(path: String!): Page
  """The latest items of a news source (as /api/news)."""
  news(
    source: NewsSource = ALL
    lang: Lang = EN
    limit: Int = 10 @max(value: 50)
    tag: String
  ): NewsList
  """The instrument search (as /api/instruments/search): words, an ISIN or a WKN, and filters."""
  instruments(
    query: String
    isin: String
    wkn: String
    type: [String!]
    issuer: [String!]
    underlying: [String!]
    currency: [String!]
    venue: [String!]
    """YYYY-MM-DD"""
    maturityFrom: String
    """YYYY-MM-DD"""
    maturityTo: String
    sort: InstrumentSort
    limit: Int = 20 @max(value: 100)
    offset: Int = 0 @max(value: 10000)
  ): InstrumentList
  """One instrument by ISIN or WKN."""
  instrument(isin: String, wkn: String): Instrument
}

type PageList {
  total: Int!
  items: [Page!]!
  meta: Meta
}

type Page {
  path: String!
  url: String!
  title: String
  description: String
  lang: Lang
  brand: Brand!
  type: String
  """last modified, ISO 8601"""
  date: String
}

type NewsList {
  items: [NewsItem!]!
  meta: Meta
}

type NewsItem {
  source: NewsSource
  date: String
  time: String
  title: String!
  url: String
  tags: [String!]!
}

type InstrumentList {
  total: Int!
  estimated: Boolean!
  items: [Instrument!]!
  meta: Meta
}

type Instrument {
  isin: String!
  wkn: String
  symbol: String
  name: String!
  type: String
  issuer: String
  underlying: String
  currency: String
  venue: String
  maturity: String
  strike: Float
  segment: String
  """invented for the demo (QZ ISINs), not real reference data"""
  testData: Boolean!
}

"""Where the answer of the route came from (its meta)."""
type Meta {
  source: String
  asOf: String
  stale: Boolean
  mock: Boolean
}

enum Brand {
  DBG
  EUREX
}

enum Lang {
  DE
  EN
}

enum NewsSource {
  ALL
  DBG_PRESS
  DBG_AD_HOC
  DBG_VOTING_RIGHTS
  DBG_REGULATORY
  EUREX_CIRCULARS
  EUREX_NEWS
  FEEDS
}

enum InstrumentSort {
  RELEVANCE
  NAME
  MATURITY
}
`;

/** the executable schema (graphql-js); the root fields resolve through `resolvers` below */
export const schema = buildSchema(SCHEMA_SDL);

const upper = (s) => (s ? String(s).toUpperCase() : null);
const enumOfSource = (s) => (s ? String(s).toUpperCase().replace(/-/g, '_') : null);
const sourceOfEnum = (e) => String(e).toLowerCase().replace(/_/g, '-');

class RouteError extends Error {
  constructor(r) {
    super(r.body?.message || `the route answered ${r.status}`);
    this.code = r.body?.error || 'route';
  }
}

async function routed(ctx, path) {
  const r = await ctx.call(path);
  if (r.status !== 200) throw new RouteError(r);
  return r;
}

const pageOf = (row) => ({
  path: row.path,
  url: row.url,
  title: row.title || null,
  description: row.description || null,
  lang: upper(row.lang),
  brand: upper(row.brand),
  type: row.type || null,
  date: row.lastModified ? new Date(Number(row.lastModified) * 1000).toISOString() : null,
});

const metaOf = (m = {}) => ({
  source: m.source ?? null, asOf: m.asOf ?? null, stale: m.stale ?? false, mock: m.mock ?? false,
});

const instrumentPath = (args, limit) => {
  const p = new URLSearchParams();
  const q = args.isin || args.wkn || args.query;
  if (q) p.set('q', q);
  ['type', 'issuer', 'underlying', 'currency', 'venue'].forEach((f) => (args[f] || []).forEach((v) => p.append(f, v)));
  ['maturityFrom', 'maturityTo'].forEach((f) => { if (args[f]) p.set(f, args[f]); });
  if (args.sort) p.set('sort', String(args.sort).toLowerCase());
  p.set('limit', String(limit));
  if (args.offset) p.set('offset', String(args.offset));
  return `/api/instruments/search?${p}`;
};

/** the root fields: (args, ctx) => value; ctx.call(path) runs a route in-process */
export const resolvers = {
  async pages(args, ctx) {
    const r = await routed(ctx, '/api/search-index.json');
    const words = String(args.query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const rows = (r.body.items || [])
      .filter((row) => (!args.brand || upper(row.brand) === args.brand)
      && (!args.lang || upper(row.lang) === args.lang)
      && (!args.type || row.type === args.type)
      && words.every((w) => `${row.title || ''} ${row.description || ''} ${row.path}`.toLowerCase().includes(w)))
      .sort((a, b) => (Number(b.lastModified) || 0) - (Number(a.lastModified) || 0));
    const items = rows.slice(args.offset, args.offset + args.limit).map(pageOf);
    return { total: rows.length, items, meta: metaOf(r.meta) };
  },
  async page(args, ctx) {
    const r = await routed(ctx, '/api/search-index.json');
    const row = (r.body.items || []).find((x) => x.path === args.path);
    return row ? pageOf(row) : null;
  },
  async news(args, ctx) {
    const p = new URLSearchParams({
      source: sourceOfEnum(args.source),
      limit: String(args.limit),
      lang: String(args.lang).toLowerCase(),
    });
    if (args.tag) p.set('tag', args.tag);
    const r = await routed(ctx, `/api/news?${p}`);
    return {
      items: (r.body.items || []).map((i) => ({
        source: enumOfSource(i.source),
        date: i.date ?? null,
        time: i.time ?? null,
        title: i.title,
        url: i.url ?? null,
        tags: i.tags || [],
      })),
      meta: metaOf(r.meta),
    };
  },
  async instruments(args, ctx) {
    const r = await routed(ctx, instrumentPath(args, args.limit));
    return {
      total: r.body.total ?? 0,
      estimated: Boolean(r.body.estimated),
      items: r.body.items || [],
      meta: metaOf(r.meta),
    };
  },
  async instrument(args, ctx) {
    if (!args.isin && !args.wkn) return null;
    const r = await routed(ctx, instrumentPath({ isin: args.isin, wkn: args.wkn }, 5));
    const code = String(args.isin || args.wkn).toUpperCase();
    return (r.body.items || []).find((i) => i.isin === code || i.wkn === code) || null;
  },
};
