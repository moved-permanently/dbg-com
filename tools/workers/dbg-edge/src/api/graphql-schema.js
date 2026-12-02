/**
 * The schema of POST/GET /api/graphql (order 84) and its resolvers. Read-only, over the data the
 * showcase already serves: every resolver calls an existing route in-process (`call(path)`:
 * /api/search-index.json, /api/news, /api/instruments/search and, for a page's content (order 111),
 * /api/content), so that route's caching, last good answer and limits apply as they are. Since
 * order 91 the schema is SDL built by graphql-js.
 * Unit tests: test/dbg-edge-graphql.test.mjs, test/dbg-edge-graphql-js.test.mjs.
 */

import { buildSchema } from 'graphql';
import { SCHEMA_SDL } from './graphql-sdl.js';
import { contentFor } from './page-content.js';
import { contentPagePath } from '../paths.js';

// the SDL lives in graphql-sdl.js (order 95), so the schema route needs no graphql-js
export { SCHEMA_SDL };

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

async function routed(ctx, path, options) {
  const r = await ctx.call(path, options);
  if (r.status !== 200) throw new RouteError(r);
  return r;
}

/**
 * a page's hreflang alternates (order 134): its twins from the language map, as /api/content
 * answers them, lang as the Lang enum; read only when a query asks for them (context.alternates,
 * the Worker's map in the isolate: no route and no cost)
 */
const alternatesField = (path, brand) => async (args, context) => {
  if (!context?.alternates) return [];
  // each brand's pairs from its own map, on its own host (Eurex since order 138)
  const list = await context.alternates(path, String(brand || 'dbg').toLowerCase());
  return list.map((a) => ({ ...a, lang: upper(a.lang) }));
};

const pageOf = (row) => ({
  path: row.path,
  url: row.url,
  title: row.title || null,
  description: row.description || null,
  lang: upper(row.lang),
  brand: upper(row.brand),
  type: row.type || null,
  date: row.lastModified ? new Date(Number(row.lastModified) * 1000).toISOString() : null,
  alternates: alternatesField(row.path, row.brand),
});

/**
 * a published page's path as /api/content takes it, or null: normalised once (paths.js), so an
 * encoded traversal (%2e%2e) cannot climb out of /api/content (order 118)
 */
const contentPath = (path) => contentPagePath(String(path || ''));

/**
 * the content field of a page (order 111): fetched only when a query asks for it, once; the
 * default resolver of graphql-js calls it. `known` is a /api/content answer already read.
 */
const lazyContent = (ctx, path, brand, known) => {
  let promise = known ? Promise.resolve(contentFor(known)) : null;
  return () => {
    promise ||= routed(ctx, `/api/content${path}`, { brand }).then((r) => contentFor(r.body));
    return promise;
  };
};

const langOf = (lang) => {
  const l = upper(String(lang || '').slice(0, 2));
  return ['DE', 'EN'].includes(l) ? l : null;
};

const metaOf = (m = {}) => ({
  source: m.source ?? null,
  asOf: m.asOf ?? null,
  stale: m.stale ?? false,
  mock: m.mock ?? false,
  partial: m.partial ?? false,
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
    if (row) return { ...pageOf(row), content: lazyContent(ctx, row.path, row.brand) };
    // not in the query index (a demo page, a page published a moment ago): its content tells
    const path = contentPath(args.path);
    if (!path) return null;
    const brand = /^\/ex-/.test(path) ? 'eurex' : 'dbg';
    const c = await ctx.call(`/api/content${path}`, { brand });
    if (c.status === 404) return null;
    if (c.status !== 200) throw new RouteError(c);
    return {
      path: c.body.path,
      url: c.body.url,
      title: c.body.metadata?.title || null,
      description: c.body.metadata?.description || null,
      lang: langOf(c.body.lang),
      brand: upper(brand),
      type: null,
      date: null,
      alternates: alternatesField(path, brand),
      content: lazyContent(ctx, path, brand, c.body),
    };
  },
  async search(args, ctx) {
    const p = new URLSearchParams({
      q: args.q, limit: String(args.limit), offset: String(args.offset),
    });
    if (args.brand) p.set('brand', args.brand.toLowerCase());
    if (args.lang) p.set('lang', args.lang.toLowerCase());
    const r = await routed(ctx, `/api/search?${p}`);
    const { index } = r.body;
    return {
      total: r.body.total,
      items: (r.body.items || []).map((i) => ({
        ...i, brand: upper(i.brand), lang: langOf(i.lang),
      })),
      index: index ? { asOf: index.asOf ?? null, pages: index.pages ?? 0 } : null,
      meta: metaOf(r.meta),
    };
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
        showcaseUrl: i.showcaseUrl ?? null,
        topic: i.topic ?? null,
        teaser: i.teaser ?? null,
        tags: i.tags || [],
      })),
      total: r.body.total ?? null,
      more: Boolean(r.body.more),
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
