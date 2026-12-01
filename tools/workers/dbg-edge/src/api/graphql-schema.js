/**
 * The schema of POST/GET /api/graphql (order 84) and its resolvers. Read-only, over the data the
 * showcase already serves: every resolver calls an existing route in-process (`call(path)`:
 * /api/search-index.json, /api/news, /api/instruments/search), so that route's caching, last good
 * answer and limits apply as they are. Unit tests: test/dbg-edge-graphql.test.mjs.
 */

const T = (type, extra = {}) => ({ type, ...extra });

/** the types: OBJECT with fields (args, cost), ENUM with values */
export const TYPES = {
  Query: {
    kind: 'OBJECT',
    description: 'Read-only access to the pages, news and instruments of the showcase.',
    fields: {
      pages: {
        type: 'PageList',
        description: 'Pages of the query indexes of both brands, newest first.',
        args: {
          brand: T('Brand'), lang: T('Lang'), type: T('String', { description: 'page, news, press release, circular' }), query: T('String', { description: 'words in title, description or path' }), limit: T('Int', { default: 20, max: 100 }), offset: T('Int', { default: 0, max: 10000 }),
        },
        cost: 'limit',
      },
      page: { type: 'Page', description: 'One page by its path.', args: { path: T('String!') } },
      news: {
        type: 'NewsList',
        description: 'The latest items of a news source (as /api/news).',
        args: {
          source: T('NewsSource', { default: 'ALL' }), lang: T('Lang', { default: 'EN' }), limit: T('Int', { default: 10, max: 50 }), tag: T('String'),
        },
        cost: 'limit',
      },
      instruments: {
        type: 'InstrumentList',
        description: 'The instrument search (as /api/instruments/search): words, an ISIN or a WKN, and filters.',
        args: {
          query: T('String'),
          isin: T('String'),
          wkn: T('String'),
          type: T('[String!]'),
          issuer: T('[String!]'),
          underlying: T('[String!]'),
          currency: T('[String!]'),
          venue: T('[String!]'),
          maturityFrom: T('String', { description: 'YYYY-MM-DD' }),
          maturityTo: T('String', { description: 'YYYY-MM-DD' }),
          sort: T('InstrumentSort'),
          limit: T('Int', { default: 20, max: 100 }),
          offset: T('Int', { default: 0, max: 10000 }),
        },
        cost: 'limit',
      },
      instrument: { type: 'Instrument', description: 'One instrument by ISIN or WKN.', args: { isin: T('String'), wkn: T('String') } },
    },
  },
  PageList: { kind: 'OBJECT', fields: { total: T('Int!'), items: T('[Page!]!'), meta: T('Meta') } },
  Page: {
    kind: 'OBJECT',
    fields: {
      path: T('String!'), url: T('String!'), title: T('String'), description: T('String'), lang: T('Lang'), brand: T('Brand!'), type: T('String'), date: T('String', { description: 'last modified, ISO 8601' }),
    },
  },
  NewsList: { kind: 'OBJECT', fields: { items: T('[NewsItem!]!'), meta: T('Meta') } },
  NewsItem: {
    kind: 'OBJECT',
    fields: {
      source: T('NewsSource'), date: T('String'), time: T('String'), title: T('String!'), url: T('String'), tags: T('[String!]!'),
    },
  },
  InstrumentList: {
    kind: 'OBJECT',
    fields: {
      total: T('Int!'), estimated: T('Boolean!'), items: T('[Instrument!]!'), meta: T('Meta'),
    },
  },
  Instrument: {
    kind: 'OBJECT',
    fields: {
      isin: T('String!'),
      wkn: T('String'),
      symbol: T('String'),
      name: T('String!'),
      type: T('String'),
      issuer: T('String'),
      underlying: T('String'),
      currency: T('String'),
      venue: T('String'),
      maturity: T('String'),
      strike: T('Float'),
      segment: T('String'),
      testData: T('Boolean!', { description: 'invented for the demo (QZ ISINs), not real reference data' }),
    },
  },
  Meta: {
    kind: 'OBJECT',
    fields: {
      source: T('String'), asOf: T('String'), stale: T('Boolean'), mock: T('Boolean'),
    },
  },
  Brand: { kind: 'ENUM', values: ['DBG', 'EUREX'] },
  Lang: { kind: 'ENUM', values: ['DE', 'EN'] },
  NewsSource: {
    kind: 'ENUM',
    values: ['ALL', 'DBG_PRESS', 'DBG_AD_HOC', 'DBG_VOTING_RIGHTS', 'DBG_REGULATORY', 'EUREX_CIRCULARS', 'EUREX_NEWS', 'FEEDS'],
  },
  InstrumentSort: { kind: 'ENUM', values: ['RELEVANCE', 'NAME', 'MATURITY'] },
};

/** the schema as SDL (for the README and GET /api/graphql/schema) */
export const SCHEMA_SDL = Object.entries(TYPES).map(([name, t]) => {
  if (t.kind === 'ENUM') return `enum ${name} {\n${t.values.map((v) => `  ${v}`).join('\n')}\n}`;
  const fields = Object.entries(t.fields).map(([f, d]) => {
    const args = d.args ? `(${Object.entries(d.args).map(([a, ad]) => `${a}: ${ad.type}${ad.default !== undefined ? ` = ${ad.default}` : ''}`).join(', ')})` : '';
    return `  ${f}${args}: ${d.type}`;
  });
  return `type ${name} {\n${fields.join('\n')}\n}`;
}).join('\n\n');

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
