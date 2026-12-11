/**
 * /api/* of the showcase hosts (contract: docs/api/README.md). Read-only JSON with CORS so
 * aem.page previews and localhost can read it too.
 */
import { errorLog } from '../error-log.js';
import { versionOf } from '../version.js';
import { serviceStatus } from './service-status.js';
import { pageAlternates } from '../alternates.js';
import {
  ApiError, CORS, errorBody, json, UPSTREAM,
} from './http.js';
import { futures } from './eurex.js';
import {
  news, newsRss, relinkNews, servedShowcase, BACKGROUND_BUDGET_MS,
} from './news.js';
import searchIndex from './search-index.js';
import { siteSearch } from './site-search.js';
import { content } from './content.js';
import { snapshot, intraday, constituents } from './index-sim.js';
import { instruments, timingHeader } from './instruments.js';
import { archiveApi } from '../archive.js';
import { cachedSearch } from './search-cache.js';
import { cachedNews, fullNewsUrl } from './news-cache.js';
import { keepsLastGood, withLastGood } from './last-good.js';
// the GraphQL engine (graphql-js) is imported on demand by the route below (order 95): fresh
// instances of every other route do not evaluate it; the SDL alone is a plain string
import { SCHEMA_SDL } from './graphql-sdl.js';
import { OPENAPI } from './openapi.js';
import { atomFeed, changes } from '../changes.js';
import { statusApi } from '../status.js';
import { limitRequest } from '../ratelimit.js';
import { brands } from '../origins.js';
import { vendorsApi, vendorApi } from '../import/vendor-store.js';
import { suspensionsApi } from '../import/suspension-store.js';
import { stableInternalPath } from '../paths.js';

// D1 refuses work when too many requests queue up; that is temporary, not an internal error
const BUSY = /overloaded|too many requests/i;

// [pattern, handler, OpenAPI path] (order 99: the path names the route in openapi.js)
const ROUTES = [
  [/^\/api\/market\/eurex\/futures\/([^/]+)$/, (m, url, env, ctx) => futures(decodeURIComponent(m[1]), env, ctx), '/api/market/eurex/futures/{product}'],
  [/^\/api\/market\/index\/([A-Z0-9]{12})$/, (m) => snapshot(m[1]), '/api/market/index/{isin}'],
  [/^\/api\/market\/index\/([A-Z0-9]{12})\/intraday$/, (m, url) => intraday(m[1], url), '/api/market/index/{isin}/intraday'],
  [/^\/api\/market\/index\/([A-Z0-9]{12})\/constituents$/, (m, url) => constituents(m[1], url), '/api/market/index/{isin}/constituents'],
  [/^\/api\/news$/, (m, url, env) => news(url, env), '/api/news'],
  [/^\/api\/search-index\.json$/, (m, url, env) => searchIndex(url, env), '/api/search-index.json'],
  // order 128: the site search as an API (the block's own ranking)
  [/^\/api\/search$/, (m, url, env, ctx) => siteSearch(url, env, ctx), '/api/search'],
  [/^\/api\/content\/(.+)$/, (m, url, env, ctx) => content(m, url, env, ctx), '/api/content/{path}'],
  [/^\/api\/instruments\/search$/, (m, url, env) => instruments(url, env), '/api/instruments/search'],
  [/^\/api\/archive$/, (m, url, env) => archiveApi(url, env), '/api/archive'],
  [/^\/api\/changes$/, (m, url, env, ctx) => changes(url, env, ctx), '/api/changes'],
  [/^\/api\/status$/, (m, url, env) => statusApi(env), '/api/status'],
  // order 144: www's Service Status (Reports, Systems, Interfaces)
  [/^\/api\/service-status$/, (m, url) => serviceStatus(url), '/api/service-status'],
  // order 162: the Import Center's vendor list (plans 367, 250) and suspensions (plan 394, the PDF)
  [/^\/api\/vendors$/, (m, url, env) => vendorsApi(env), '/api/vendors'],
  [/^\/api\/vendors\/([a-z0-9-]{1,90})$/, (m, url, env) => vendorApi(m[1], env), '/api/vendors/{id}'],
  [/^\/api\/suspensions$/, (m, url, env) => suspensionsApi(env), '/api/suspensions'],
];

/**
 * Every public route this module answers, as "METHOD /path" (OpenAPI paths): the table above
 * (GET) and the routes handled before it. openapi.js describes exactly these
 * (test/dbg-edge-openapi.test.mjs).
 */
export const PUBLIC_ROUTES = [
  ...ROUTES.map(([, , path]) => `GET ${path}`),
  'GET /api/news.rss',
  'GET /api/changes.atom',
  'GET /api/graphql',
  'POST /api/graphql',
  'GET /api/graphql/schema',
  'GET /api/darksite',
  'GET /api/openapi.json',
  'GET /api/version',
  'GET /api/docs',
  'GET /api/docs.md',
  'GET /api/types/{file}',
  'GET /api/examples/nextjs',
  'GET /api/examples/nextjs/{file}',
  'GET /api/examples/node',
  'GET /api/examples/node/{file}',
  'GET /api/sbom',
  'GET /api/sbom/{name}.json',
];

const DOC_TYPES = {
  '/api/docs': 'text/html; charset=utf-8',
  '/api/docs.md': 'text/markdown; charset=utf-8',
};

/**
 * the headless example's source (order 125): the index page, or one listed file as text (the
 * name decoded once, looked up in the list: nothing else of the bundle or the Worker is reachable)
 */
async function exampleSource(url) {
  const bundle = await import('./docs-bundle.js');
  // since order 136 also the plain Node.js example (/api/examples/node/)
  const node = url.pathname === '/api/examples/node' || url.pathname.startsWith('/api/examples/node/');
  const EXAMPLE_HTML = node ? bundle.EXAMPLE_NODE_HTML : bundle.EXAMPLE_HTML;
  const EXAMPLE = node ? bundle.EXAMPLE_NODE : bundle.EXAMPLE;
  const headers = { 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex, nofollow', ...CORS };
  const rest = url.pathname.slice(node ? '/api/examples/node'.length : '/api/examples/nextjs'.length).replace(/^\/+/, '');
  if (!rest) {
    return new Response(EXAMPLE_HTML, {
      headers: { ...headers, 'cache-control': 'public, max-age=300, no-transform', 'content-type': 'text/html; charset=utf-8' },
    });
  }
  let file = rest;
  try {
    file = decodeURIComponent(rest);
  } catch { /* not a listed name */ }
  if (!Object.hasOwn(EXAMPLE, file)) return json(errorBody('not-found', `no example file ${file}`), { status: 404 });
  return new Response(EXAMPLE[file], { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
}

/**
 * the read-only copies of the README and the types (order 124), from the bundle built at deploy
 * (docs-bundle.js, loaded on demand: 260 KB of strings no other route needs)
 */
async function docs(url) {
  const { DOCS_HTML, DOCS_MARKDOWN, TYPES } = await import('./docs-bundle.js');
  const headers = { 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex, nofollow', ...CORS };
  if (DOC_TYPES[url.pathname]) {
    const html = url.pathname === '/api/docs';
    // no-transform for the HTML: Cloudflare removes the ETag of HTML it changes on the way (the
    // zone's analytics beacon, email obfuscation); left unchanged, the ETag reaches the client
    const own = html ? { 'cache-control': 'public, max-age=300, no-transform' } : {};
    return new Response(html ? DOCS_HTML : DOCS_MARKDOWN, {
      headers: { ...headers, ...own, 'content-type': DOC_TYPES[url.pathname] },
    });
  }
  if (url.pathname.startsWith('/api/examples/nextjs') || url.pathname === '/api/examples/node'
    || url.pathname.startsWith('/api/examples/node/')) return exampleSource(url);
  const file = url.pathname.slice('/api/types/'.length);
  if (!Object.hasOwn(TYPES, file)) return json(errorBody('not-found', `no type file ${file}: api.d.ts or graphql.d.ts`), { status: 404 });
  return new Response(TYPES[file], { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
}

/**
 * the SBOMs (order 132): the index page, or one listed CycloneDX file as committed
 * (sbom-bundle.js, built by tools/sbom/generate.mjs, loaded on demand). Only the names of the
 * bundle are served, looked up as own keys: nothing else is reachable.
 */
async function sbom(url) {
  const { SBOM_HTML, SBOM } = await import('./sbom-bundle.js');
  const headers = { 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex, nofollow', ...CORS };
  const rest = url.pathname.slice('/api/sbom'.length);
  if (rest === '' || rest === '/') {
    return new Response(SBOM_HTML, {
      headers: { ...headers, 'cache-control': 'public, max-age=300, no-transform', 'content-type': 'text/html; charset=utf-8' },
    });
  }
  const name = /^\/([a-z0-9-]+)\.json$/.exec(rest)?.[1];
  if (!name || !Object.hasOwn(SBOM, name)) {
    return json(errorBody('not-found', `no SBOM ${rest.slice(1)}: ${Object.keys(SBOM).map((n) => `${n}.json`).join(', ')}`), { status: 404 });
  }
  return new Response(SBOM[name], { headers: { ...headers, 'content-type': 'application/vnd.cyclonedx+json; version=1.6' } });
}

// ctx goes to the handler (order 113): a route that stores something after answering (changes.js
// keeps its log reads 60 s) hands that write to ctx.waitUntil, else the runtime cancels it
async function answer(route, url, env, started, ctx) {
  try {
    const {
      body, meta, maxAge, timing, headers: own = {},
    } = await route[1](route[0], url, env, ctx);
    const tookMs = Date.now() - started;
    const headers = { ...own, ...(timing ? { 'server-timing': timingHeader([...timing, { name: 'total', dur: tookMs }]) } : {}) };
    return json({ ...body, meta: { ...meta, tookMs } }, { maxAge, headers });
  } catch (e) {
    if (e instanceof ApiError) return json(errorBody(e.code, e.message), { status: e.status });
    if (BUSY.test(e?.message)) {
      return json(errorBody('busy', 'the database is busy, try again in a moment'), { status: 503, headers: { 'retry-after': '2' } });
    }
    // eslint-disable-next-line no-console
    console.error(errorLog('api', url, e));
    return json(errorBody('internal', 'internal error'), { status: 500 });
  }
}

/**
 * /api/graphql (order 84): POST { query, variables, operationName } or GET ?query=&variables=;
 * GET /api/graphql/schema answers the SDL. The resolvers call the routes of this module
 * in-process, so their caching and limits apply; a GET answer is cached as long as the shortest of
 * the routes it used, a POST answer not at all. Invalid queries answer 400.
 */
/** the largest GraphQL body and variables (order 118); the query itself: LIMITS.length */
const MAX_BODY = 65536;
const MAX_VARIABLES = 8000;
/** the longest path and query of an API request (GraphQL GET: its query may be 8,000 characters) */
const MAX_URL = 2048;
const MAX_GRAPHQL_URL = 32768;

async function graphql(request, env, ctx, url) {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', ...CORS };
  if (url.pathname === '/api/graphql/schema') {
    return new Response(SCHEMA_SDL, { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  }
  let input;
  if (request.method === 'POST') {
    // bounded before parsing (order 118): a body of 64 KB, no batches
    const text = await request.text().catch(() => '');
    if (new TextEncoder().encode(text).length > MAX_BODY) {
      return json({ errors: [{ message: `The request body is larger than ${MAX_BODY} bytes` }] }, { status: 413 });
    }
    try {
      input = JSON.parse(text);
    } catch (e) {
      input = null;
    }
    if (Array.isArray(input)) return json({ errors: [{ message: 'Batching is not supported: send one query per request' }] }, { status: 400 });
    if (!input || typeof input !== 'object') return json({ errors: [{ message: 'The body must be JSON: { "query": "…" }' }] }, { status: 400 });
  } else if (request.method === 'GET') {
    const p = url.searchParams;
    let variables = {};
    try {
      variables = p.get('variables') ? JSON.parse(p.get('variables')) : {};
    } catch (e) {
      return json({ errors: [{ message: 'variables must be JSON' }] }, { status: 400 });
    }
    input = { query: p.get('query'), variables, operationName: p.get('operationName') || null };
  } else return json(errorBody('method-not-allowed', 'only GET or POST'), { status: 405 });
  if (JSON.stringify(input.variables ?? {}).length > MAX_VARIABLES) {
    return json({ errors: [{ message: `The variables are longer than ${MAX_VARIABLES} characters` }] }, { status: 400 });
  }
  const ages = [];
  // { brand } runs the route as on that brand's host (a page's content comes from its own site)
  const call = async (path, { brand } = {}) => {
    // a path the URL parser would change (an encoded dot segment) reaches no route (order 118)
    if (!stableInternalPath(path)) return { status: 400, body: errorBody('bad-path', 'not a route path'), meta: {} };
    const host = brand && brands(env).find((b) => b.brand === brand)?.host;
    // eslint-disable-next-line no-use-before-define
    const resp = await api(new Request(new URL(path, host ? `https://${host}` : url.origin)), env, ctx);
    const body = await resp.json().catch(() => null);
    ages.push(Number(/max-age=(\d+)/.exec(resp.headers.get('cache-control') || '')?.[1] || 0));
    const { meta = {}, ...rest } = body || {};
    return { status: resp.status, body: rest, meta };
  };
  const [{ execute, queryCost }, { resolvers }] = await Promise.all([import('./graphql.js'), import('./graphql-schema.js')]);
  // each request counts with its computed cost (order 96): cost 500 uses 100 times cost 5
  const rate = await limitRequest(request, env, 'graphql', queryCost(input));
  if (rate.response) return rate.response;
  // a page's alternates from its brand's language map in the isolate (orders 134, 138), on its host
  const alternates = async (path, brand = 'dbg') => {
    const site = brands(env).find((b) => b.brand === brand);
    return site ? pageAlternates(env, ctx, site.host, path) : [];
  };
  const result = await execute(input, { resolvers, call, alternates });
  const invalid = !('data' in result);
  const maxAge = request.method === 'GET' && !invalid && !result.errors ? Math.min(60, ...(ages.length ? ages : [60])) : 0;
  return new Response(JSON.stringify(result), {
    status: invalid ? 400 : 200,
    headers: {
      ...headers,
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
      'x-rate-limit': rate.header,
    },
  });
}

export default async function api(request, env, ctx) {
  const started = Date.now();
  const url = new URL(request.url);
  const isGraphql = url.pathname === '/api/graphql' || url.pathname === '/api/graphql/schema';
  // very long values are refused before any work (order 118)
  if (`${url.pathname}${url.search}`.length > (isGraphql ? MAX_GRAPHQL_URL : MAX_URL)) {
    return json(errorBody('too-long', `the address is longer than ${isGraphql ? MAX_GRAPHQL_URL : MAX_URL} characters`), { status: 414 });
  }
  if (request.method === 'OPTIONS') {
    // the GraphQL endpoint takes POST from other origins (aem.page previews) as well
    const methods = isGraphql ? { 'access-control-allow-methods': 'GET, POST, OPTIONS' } : {};
    return new Response(null, { status: 204, headers: { ...CORS, ...methods } });
  }
  if (isGraphql) return graphql(request, env, ctx, url);
  if (!['GET', 'HEAD'].includes(request.method)) {
    return json(errorBody('method-not-allowed', 'only GET'), { status: 405 });
  }
  // how long one upstream attempt may take (http.js); 4 s unless the env says otherwise
  if (env.UPSTREAM_TIMEOUT_MS) {
    UPSTREAM.timeoutMs = Number(env.UPSTREAM_TIMEOUT_MS) || UPSTREAM.timeoutMs;
  }
  // the OpenAPI description of the routes above (order 99)
  if (url.pathname === '/api/openapi.json') return json(OPENAPI, { maxAge: 300 });
  // which commit is serving (order 145): never cached
  if (url.pathname === '/api/version') {
    return new Response(JSON.stringify(versionOf(env)), {
      headers: {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...CORS,
      },
    });
  }
  if (DOC_TYPES[url.pathname] || url.pathname.startsWith('/api/types/') || url.pathname === '/api/examples/nextjs'
    || url.pathname.startsWith('/api/examples/nextjs/') || url.pathname === '/api/examples/node'
    || url.pathname.startsWith('/api/examples/node/')) return docs(url);
  if (url.pathname === '/api/sbom' || url.pathname.startsWith('/api/sbom/')) return sbom(url);
  // the publish event feed as Atom (order 100); the JSON form is in ROUTES
  if (url.pathname === '/api/changes.atom') {
    try {
      const { body, headers: own } = await changes(url, env, ctx);
      const atom = atomFeed(body.items, { self: `${url.origin}/api/changes.atom`, updated: new Date().toISOString() });
      return new Response(atom, {
        headers: {
          'content-type': 'application/atom+xml; charset=utf-8', 'cache-control': 'public, max-age=60', 'x-robots-tag': 'noindex, nofollow', ...own, ...CORS,
        },
      });
    } catch (e) {
      if (e instanceof ApiError) return json(errorBody(e.code, e.message), { status: e.status });
      throw e;
    }
  }
  if (url.pathname === '/api/news.rss') {
    return withLastGood(url, env, async () => {
      try {
        return await newsRss(url, env);
      } catch (e) {
        if (e instanceof ApiError) return json(errorBody(e.code, e.message), { status: e.status });
        throw e;
      }
    }, ctx);
  }
  const route = ROUTES.map(([re, handle]) => [re.exec(url.pathname), handle]).find(([m]) => m);
  if (!route) return json(errorBody('not-found', `no API at ${url.pathname}`), { status: 404 });
  const respond = () => answer(route, url, env, started, ctx);
  // the product search: identical searches within a minute go to D1 once (search-cache.js)
  if (url.pathname === '/api/instruments/search') return cachedSearch(url, env, respond, started, ctx);
  // the news lists: the last good answer while a fresh one is fetched (news-cache.js)
  // one entry per source, language and tag holds the longest list; each answer is cut to its limit
  if (url.pathname === '/api/news') {
    // a refresh in the background reads the paged lists with more time (order 121)
    const full = ({ background = false } = {}) => answer(route, fullNewsUrl(url), background
      ? { ...env, NEWS_PAGING_BUDGET_MS: BACKGROUND_BUDGET_MS } : env, started, ctx);
    // order 203d: the links to our copies as of now, in every answer served (cached or copied)
    const relink = (text) => servedShowcase(url, env).then((s) => relinkNews(text, s));
    return withLastGood(url, env, () => cachedNews(url, env, full, ctx, { relink }), ctx);
  }
  // the market and Eurex data: the last good answer when the upstream fails (last-good.js)
  if (keepsLastGood(url.pathname)) return withLastGood(url, env, respond, ctx);
  return respond();
}
