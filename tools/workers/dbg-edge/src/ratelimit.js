/**
 * Abuse protection for the public APIs (order 96), with the Workers Rate Limiting binding: one
 * binding per route group (wrangler.toml `ratelimits`, 60 s), counted per client address and
 * Cloudflare location. GraphQL requests count with their computed query cost (`delta`), so a
 * cost-500 query uses 100 times what a cost-5 one does; every other request counts 1.
 * Never limited: pages, preflights, the dark-site webhook, requests with the import token and
 * signed-in approvers. Over the limit: 429 with Retry-After and { error, message }. When the
 * binding is missing (tests, local) or fails, the request is answered: the limiter never takes
 * the APIs down. Counts are eventually consistent: a burst can pass the limit by a few requests.
 * Unit tests: test/dbg-edge-ratelimit.test.mjs.
 */
import { verifySession } from './gate.js';
import { CORS, errorBody } from './api/http.js';

/**
 * Units per client and minute, per Cloudflare location. Generous for people: a conference
 * Wi-Fi shares one address, the demo pages poll, and search answers while typing. The readiness
 * check sends one request every 2.1 s (under 30 a minute, from GitHub's or our address).
 * GraphQL: a demo page load costs 12 (three queries of cost 4), the most expensive query 500.
 * Keep in step with wrangler.toml.
 */
export const LIMITS_PER_MINUTE = {
  graphql: 1200,
  search: 600,
  news: 600,
  content: 600,
  other: 1200,
};
export const PERIOD_S = 60;
const BINDINGS = {
  graphql: 'RL_GRAPHQL', search: 'RL_SEARCH', news: 'RL_NEWS', content: 'RL_CONTENT', other: 'RL_OTHER',
};

/** the group of an API request, or null when it is never limited */
export function routeGroup(url, method = 'GET') {
  const path = url.pathname;
  if (method === 'OPTIONS' || !path.startsWith('/api/')) return null;
  if (path === '/api/darksite/switch' || path.startsWith('/api/darksite/switch/')) return null;
  if (path === '/api/graphql') return 'graphql';
  if (path === '/api/instruments/search') return 'search';
  if (path === '/api/news' || path === '/api/news.rss') return 'news';
  if (path.startsWith('/api/content/') || path === '/api/search-index.json') return 'content';
  return 'other';
}

/** an IPv6 address as its /64 network ("2001:db8:abcd:12::/64"); null when not IPv6 */
function ipv6Network(ip) {
  if (!ip.includes(':')) return null;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back]
    : front;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** the counter key: group and client address (an IPv6 client by its /64) */
export function clientKey(request, group) {
  const ip = (request.headers.get('cf-connecting-ip') || '').trim();
  if (!ip) return `${group}:unknown`;
  return `${group}:${ipv6Network(ip) || ip}`;
}

const approverList = (env) => String(env.APPROVERS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** never limited: the import token, or a signed-in approver (anyone signed in without APPROVERS) */
export async function exempt(request, env) {
  if (env.IMPORT_TOKEN && request.headers.get('authorization') === `Bearer ${env.IMPORT_TOKEN}`) return true;
  const cookie = (request.headers.get('cookie') || '').split(';').map((c) => c.trim())
    .find((c) => c.startsWith('dbg_gate='));
  if (!cookie || !env.GATE_COOKIE_KEY) return false;
  const session = await verifySession(cookie.slice('dbg_gate='.length), env.GATE_COOKIE_KEY).catch(() => null);
  const user = String(session?.user || session?.sub || '').toLowerCase();
  if (!session || !user) return false;
  const approvers = approverList(env);
  return !approvers.length || approvers.includes(user);
}

/** the 429 answer, in the shape of the other API errors */
export function tooMany(group) {
  const body = errorBody('rate-limited', `Too many ${group} requests from your address: try again in ${PERIOD_S} s`);
  return new Response(JSON.stringify(body), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      ...CORS,
      'access-control-expose-headers': 'retry-after',
      'retry-after': String(PERIOD_S),
    },
  });
}

/**
 * Counts the request: { response, state, header }. `response` is the 429 answer when over the
 * limit, else null; `state` counted | over | exempt | no-binding | failed:<error>; `header` the
 * x-rate-limit value ("graphql; cost=21; counted") for the answer. `delta` is the weight (>= 1).
 */
export async function limitRequest(request, env, group, delta = 1) {
  const weight = Math.max(1, Math.ceil(delta));
  // the probe (order 96, temporary): `x-rate-limit-probe: 1` counts only against RL_PROBE (5 in
  // 10 s) under a key of its own, so it can limit nobody but its sender and never the real counters
  const probe = request.headers.get('x-rate-limit-probe') === '1' && env.RL_PROBE?.limit;
  const tag = probe ? '; probe' : '';
  const result = (state, response = null) => ({ response, state, header: `${group}; cost=${weight}; ${state}${tag}` });
  const binding = probe ? env.RL_PROBE : env[BINDINGS[group]];
  if (!binding?.limit) return result('no-binding');
  if (await exempt(request, env)) return result('exempt');
  try {
    const key = `${probe ? 'probe:' : ''}${clientKey(request, group)}`;
    const { success } = await binding.limit({ key, delta: weight });
    if (success) return result('counted');
    const over = result('over', tooMany(group));
    over.response.headers.set('x-rate-limit', over.header);
    return over;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('rate limit', e.message);
    return result(`failed:${e?.name || 'Error'}`);
  }
}

/** the answer with its x-rate-limit header (a copy when its headers cannot be changed) */
export function tagged(response, rate) {
  if (!rate?.header || !response) return response;
  try {
    response.headers.set('x-rate-limit', rate.header);
    return response;
  } catch (e) {
    const copy = new Response(response.body, response);
    copy.headers.set('x-rate-limit', rate.header);
    return copy;
  }
}
