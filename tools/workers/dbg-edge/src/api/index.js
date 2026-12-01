/**
 * /api/* of the showcase hosts (contract: docs/api/README.md). Read-only JSON with CORS so
 * aem.page previews and localhost can read it too.
 */
import {
  ApiError, CORS, errorBody, json, UPSTREAM,
} from './http.js';
import { futures } from './eurex.js';
import { news, newsRss } from './news.js';
import searchIndex from './search-index.js';
import { content } from './content.js';
import { snapshot, intraday, constituents } from './index-sim.js';
import { instruments, timingHeader } from './instruments.js';
import { archiveApi } from '../archive.js';
import { cachedSearch } from './search-cache.js';
import { cachedNews } from './news-cache.js';
import { keepsLastGood, withLastGood } from './last-good.js';

// D1 refuses work when too many requests queue up; that is temporary, not an internal error
const BUSY = /overloaded|too many requests/i;

const ROUTES = [
  [/^\/api\/market\/eurex\/futures\/([^/]+)$/, (m) => futures(decodeURIComponent(m[1]))],
  [/^\/api\/market\/index\/([A-Z0-9]{12})$/, (m) => snapshot(m[1])],
  [/^\/api\/market\/index\/([A-Z0-9]{12})\/intraday$/, (m, url) => intraday(m[1], url)],
  [/^\/api\/market\/index\/([A-Z0-9]{12})\/constituents$/, (m, url) => constituents(m[1], url)],
  [/^\/api\/news$/, (m, url, env) => news(url, env)],
  [/^\/api\/search-index\.json$/, (m, url, env) => searchIndex(url, env)],
  [/^\/api\/content\/(.+)$/, (m, url, env) => content(m, url, env)],
  [/^\/api\/instruments\/search$/, (m, url, env) => instruments(url, env)],
  [/^\/api\/archive$/, (m, url, env) => archiveApi(url, env)],
];

async function answer(route, url, env, started) {
  try {
    const {
      body, meta, maxAge, timing,
    } = await route[1](route[0], url, env);
    const tookMs = Date.now() - started;
    const headers = timing ? { 'server-timing': timingHeader([...timing, { name: 'total', dur: tookMs }]) } : {};
    return json({ ...body, meta: { ...meta, tookMs } }, { maxAge, headers });
  } catch (e) {
    if (e instanceof ApiError) return json(errorBody(e.code, e.message), { status: e.status });
    if (BUSY.test(e?.message)) {
      return json(errorBody('busy', 'the database is busy, try again in a moment'), { status: 503, headers: { 'retry-after': '2' } });
    }
    // eslint-disable-next-line no-console
    console.error('api', url.pathname, e);
    return json(errorBody('internal', 'internal error'), { status: 500 });
  }
}

export default async function api(request, env, ctx) {
  const started = Date.now();
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!['GET', 'HEAD'].includes(request.method)) {
    return json(errorBody('method-not-allowed', 'only GET'), { status: 405 });
  }
  // how long one upstream attempt may take (http.js); 6 s unless the env says otherwise
  if (env.UPSTREAM_TIMEOUT_MS) {
    UPSTREAM.timeoutMs = Number(env.UPSTREAM_TIMEOUT_MS) || UPSTREAM.timeoutMs;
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
  const respond = () => answer(route, url, env, started);
  // the product search: identical searches within a minute go to D1 once (search-cache.js)
  if (url.pathname === '/api/instruments/search') return cachedSearch(url, env, respond, started, ctx);
  // the news lists: the last good answer while a fresh one is fetched (news-cache.js)
  if (url.pathname === '/api/news') {
    return withLastGood(url, env, () => cachedNews(url, env, respond, ctx), ctx);
  }
  // the market and Eurex data: the last good answer when the upstream fails (last-good.js)
  if (keepsLastGood(url.pathname)) return withLastGood(url, env, respond, ctx);
  return respond();
}
