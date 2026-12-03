/**
 * How do we know it works (order 104): every 5 minutes the existing cron probes the Worker's own
 * upstreams with short timeouts, and GET /api/status shows the last 24 hours per check.
 *
 * Checks (14; subrequests per run in brackets): the aem.live origins by HEAD, the group's /dbg-de
 * and Eurex's /ex-en and, since order 151, /ex-de (3), the six news sources' list pages and www's
 * German circulars list (order 151), which must still parse (7), the Eurex quotes of FDAX through
 * the same code as /api/market/eurex/futures (2), a tiny query on the instrument database (1),
 * the GraphQL engine with { __typename } in-process (0), the dark-site copies' age in IMPORTS (1);
 * then one batch that creates the table if missing, writes the 14 rows and prunes rows older than
 * 24 h (1). 15 subrequests per run (12 fetches and 3 D1 calls; 13 before order 151), 288 runs,
 * 4,320 subrequests a day; 4,032 rows kept, written and pruned a day (14 rows a run, one write
 * batch).
 *
 * Stored in D1 IMPORTS, table status_checks (check_id, at, ok, ms, reason), index on
 * (check_id, at). Nothing internal is answered: no URLs, hostnames, tokens or people; reasons are
 * short and stripped of URLs. Unit tests: test/dbg-edge-status.test.mjs.
 */
import { ApiError } from './api/http.js';
import { newsSourceUrl, parseNews } from './api/news.js';
import { futures } from './api/eurex.js';
import { darkState } from './darksite.js';
import { outbound } from './outbound.js';
import { importPlansStatus } from './plans.js';
import { readCopies, copyLogStatus } from './changes-copy.js';

export const EVERY_MINUTES = 5;
/** how many runs of each check /api/status lists (half an hour: the status watch every 30 min) */
export const RECENT_RUNS = 6;
const DAY = 24 * 3600 * 1000;
const TIMEOUT_MS = 5000;
const DARK_MAX_AGE_MIN = 60;

const NEWS = [
  ['eurex-circulars', 'Eurex circulars'], ['eurex-circulars', 'Eurex circulars (German)', 'de'], ['eurex-news', 'Eurex news'], ['dbg-press', 'Deutsche Börse press releases'],
  ['dbg-ad-hoc', 'Ad-hoc announcements'], ['dbg-voting-rights', 'Notifications of major holdings'], ['dbg-regulatory', 'Other regulatory announcements'],
];

/** the checks: id, a public name, and the probe (env, signal) => { ok, reason } */
export const CHECKS = [
  { id: 'pages-dbg', name: 'Deutsche Börse Group pages', page: { site: 'dbg-com', path: '/dbg-de' } },
  { id: 'pages-eurex', name: 'Eurex pages', page: { site: 'dbg-eurex', path: '/ex-en' } },
  { id: 'pages-eurex-de', name: 'Eurex pages (German)', page: { site: 'dbg-eurex', path: '/ex-de' } },
  ...NEWS.map(([source, name, lang]) => ({
    id: `news-${source}${lang ? `-${lang}` : ''}`, name: `News: ${name}`, news: source, ...(lang && { lang }),
  })),
  { id: 'quotes-eurex', name: 'Eurex futures quotes' },
  { id: 'database', name: 'Instrument database' },
  { id: 'graphql', name: 'GraphQL engine' },
  { id: 'darksite-copies', name: 'Dark-site copies' },
];

export const shouldProbe = (date) => date.getUTCMinutes() % EVERY_MINUTES === 0;

export function percentile(values, p) {
  const sorted = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

/** a short reason without URLs */
export function cleanReason(e) {
  if (e && typeof e === 'object' && 'status' in e && !(e instanceof Error)) return `HTTP ${e.status}`;
  const text = String(e?.message ?? e ?? 'failed').replace(/https?:\/\/\S+/g, '…').replace(/\s+/g, ' ').trim();
  return text.slice(0, 120);
}

const NO_CACHE = { cf: { cacheTtl: 0, cacheEverything: false } };
const failed = (reason) => ({ ok: false, reason });

async function probe(check, env, signal) {
  if (check.page) {
    const host = `main--${check.page.site}--moved-permanently.aem.live`;
    const res = await outbound(`https://${host}${check.page.path}`, { method: 'HEAD', signal, ...NO_CACHE });
    return res.status === 200 ? { ok: true } : failed(cleanReason({ status: res.status }));
  }
  if (check.news) {
    const res = await outbound(newsSourceUrl(check.news, check.lang), { headers: { accept: 'text/html' }, signal, ...NO_CACHE });
    if (!res.ok) return failed(cleanReason({ status: res.status }));
    const items = parseNews(check.news, await res.text());
    return items.length ? { ok: true } : failed('the list page has no items we can read');
  }
  if (check.id === 'quotes-eurex') {
    const { body } = await futures('FDAX', env);
    return body.expiries?.length ? { ok: true } : failed('no expiries in the quotes');
  }
  if (check.id === 'database') {
    if (!env.INSTRUMENTS) return failed('not set up');
    const row = await env.INSTRUMENTS.prepare('SELECT 1 AS ok').bind().first();
    return row?.ok === 1 ? { ok: true } : failed('no answer');
  }
  if (check.id === 'graphql') {
    const [{ execute }, { resolvers }] = await Promise.all([import('./api/graphql.js'), import('./api/graphql-schema.js')]);
    const r = await execute({ query: '{ __typename }' }, { resolvers, call: async () => ({ status: 503, body: {} }) });
    return r.data?.__typename === 'Query' ? { ok: true } : failed('no data'); // eslint-disable-line no-underscore-dangle
  }
  if (check.id === 'darksite-copies') {
    const { results } = await env.IMPORTS.prepare('SELECT fetched_at FROM darksite_copies').bind().all()
      .catch(() => ({ results: [] }));
    if (!results?.length) return failed('no copies');
    const oldest = Math.min(...results.map((r) => Date.parse(r.fetched_at)));
    const minutes = Math.round((Date.now() - oldest) / 60000);
    return minutes <= DARK_MAX_AGE_MIN ? { ok: true } : failed(`the oldest copy is ${minutes} min old`);
  }
  return failed('unknown check');
}

const TABLE = [
  'CREATE TABLE IF NOT EXISTS status_checks (check_id TEXT NOT NULL, at INTEGER NOT NULL, ok INTEGER NOT NULL, ms INTEGER, reason TEXT)',
  'CREATE INDEX IF NOT EXISTS status_checks_check_at ON status_checks (check_id, at)',
];
const ready = new WeakSet();
async function ensureTable(env) {
  if (ready.has(env.IMPORTS)) return;
  await env.IMPORTS.batch(TABLE.map((sql) => env.IMPORTS.prepare(sql)));
  ready.add(env.IMPORTS);
}

/** one probe run: every check with its timeout, then one batch that writes the rows and prunes */
export async function runStatusProbes(env, now = new Date(), { timeoutMs = TIMEOUT_MS } = {}) {
  if (!env.IMPORTS) return [];
  const at = now.getTime();
  const results = await Promise.all(CHECKS.map(async (check) => {
    const started = Date.now();
    const signal = AbortSignal.timeout(timeoutMs);
    let outcome;
    try {
      outcome = await Promise.race([
        probe(check, env, signal),
        new Promise((resolve) => { signal.addEventListener('abort', () => resolve(failed(`timeout after ${timeoutMs} ms`))); }),
      ]);
    } catch (e) {
      outcome = failed(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `timeout after ${timeoutMs} ms` : cleanReason(e));
    }
    return {
      id: check.id,
      ok: outcome.ok,
      ms: Date.now() - started,
      reason: outcome.ok ? null : outcome.reason,
    };
  }));
  const insert = env.IMPORTS.prepare(`INSERT INTO status_checks (check_id, at, ok, ms, reason) VALUES ${results.map(() => '(?, ?, ?, ?, ?)').join(', ')}`)
    .bind(...results.flatMap((r) => [r.id, at, r.ok ? 1 : 0, r.ms, r.reason]));
  const prune = env.IMPORTS.prepare('DELETE FROM status_checks WHERE at < ?').bind(at - DAY);
  // one batch, one subrequest: the table and index if missing (idempotent), the rows, the pruning
  await env.IMPORTS.batch([...TABLE.map((sql) => env.IMPORTS.prepare(sql)), insert, prune]);
  ready.add(env.IMPORTS);
  return results;
}

const iso = (ms) => new Date(ms).toISOString();

/**
 * the answer of the stored rows: per check up, uptime, p50/p95, last failure; fresh when the
 * newest run is less than 15 minutes old
 */
export function summarizeStatus(rows, now = Date.now()) {
  const recent = rows.filter((r) => r.at >= now - DAY);
  const last = recent.reduce((m, r) => Math.max(m, r.at), 0);
  const checks = CHECKS.map((c) => {
    const mine = recent.filter((r) => r.check_id === c.id).sort((a, b) => a.at - b.at);
    const newest = mine[mine.length - 1];
    const failure = [...mine].reverse().find((r) => !r.ok);
    return {
      id: c.id,
      name: c.name,
      up: newest ? Boolean(newest.ok) : null,
      uptime24h: mine.length
        ? Math.round((mine.filter((r) => r.ok).length / mine.length) * 1000) / 10
        : null,
      runs24h: mine.length,
      p50Ms: percentile(mine.map((r) => r.ms), 50),
      p95Ms: percentile(mine.map((r) => r.ms), 95),
      lastRunAt: newest ? iso(newest.at) : null,
      lastFailure: failure ? { at: iso(failure.at), reason: failure.reason || 'failed' } : null,
      // order 141: the last RECENT_RUNS runs, newest first (true = passed), for the status watch
      recentRuns: [...mine].reverse().slice(0, RECENT_RUNS).map((r) => Boolean(r.ok)),
    };
  });
  return {
    checkedAt: last ? iso(last) : null,
    fresh: Boolean(last) && now - last < 3 * EVERY_MINUTES * 60000,
    checks,
  };
}

/** GET /api/status (route answer, api/index.js) */
export async function statusApi(env) {
  if (!env.IMPORTS) throw new ApiError(503, 'unavailable', 'the status is not set up');
  const now = Date.now();
  await ensureTable(env);
  const { results } = await env.IMPORTS.prepare('SELECT check_id, at, ok, ms, reason FROM status_checks WHERE at >= ?')
    .bind(now - DAY).all();
  const dark = await darkState(env).catch(() => null);
  const darksite = Object.fromEntries(['dbg', 'eurex'].map((b) => {
    const s = dark?.[b];
    if (!s) return [b, { on: null }];
    return [b, { on: Boolean(s.on), ...(s.on && s.since ? { since: s.since } : {}) }];
  }));
  return {
    body: {
      everyMinutes: EVERY_MINUTES,
      windowHours: 24,
      ...summarizeStatus(results || [], now),
      darksite,
      // order 161: the import plans' connectors and the runner's last minutes, in counts only
      importPlans: await importPlansStatus(env).catch(() => null),
      // order 175: how deep the publish feed's admin log read reaches, in counts and times only
      changesLog: copyLogStatus(await readCopies(env)),
    },
    meta: {
      source: 'Probes of the showcase Worker (every 5 minutes)', asOf: new Date(now).toISOString(), delayMinutes: null, mock: false,
    },
    maxAge: 30,
  };
}
