/**
 * The Eurex circulars plan (order 203, next to plan 9600 of /import-plans): the connector
 * eurex-circulars reads our two circulars lists' sources on www.eurex.com (EN and DE, the last 12
 * months), the target circular-pages copies each circular without a page and publishes it on
 * dbg-eurex under www's own path (circulars.js), as plan 9600 publishes the IR announcements: a
 * generated document in D1 docs (feed circular), served by the overlay, previewed and published
 * with dbg-eurex's key (ADMIN_API_KEY_EUREX). Without that key the plan reads nothing and says so.
 *
 * Polite to www.eurex.com as plan 9600 is to www: one page at a time, at least CIRCULAR_GAP_MS
 * apart (list pages too, fresh, not the edge cache), a browser's user agent; the first 403 or 429
 * stops the run. At most perRun details a run (25), none started after CIRCULAR_BUDGET_MS; the
 * pilot (column limit) caps how many are ever taken. The sheet's minutes column keeps its runs
 * off plan 9600's minutes.
 *
 * Never over a document of the site: a path the dbg-eurex preview already answers that this plan
 * did not write (no docs row of feed circular) is left alone and counted (exists), as the first
 * Eurex batch's /ex-en/find/circulars/circular-5789576. A circular www does not answer is failed
 * and tried again, three times at most. An item a list stops showing is never treated as gone:
 * its row and its copy stay, and it still counts. Tests: test/circular-plan.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { readPagedList, PRESS_PAGING } from '../api/news.js';
import { outbound } from '../outbound.js';
import {
  CIRCULAR_LISTS, circularPage, circularTodo, circularPathOf,
} from './circulars.js';
import { publishPage, canPublish } from './publish.js';
import { registerConnector } from './connectors.js';
import { registerTarget } from './plan-targets.js';

export const CIRCULAR_GAP_MS = 2500;
export const CIRCULAR_BUDGET_MS = 150000;
export const CIRCULAR_PER_RUN = 25;
/** the time each list may take to read at the plan's pace (about 5 pages of 50) */
export const CIRCULAR_LIST_BUDGET_MS = 60000;
/** the page's version: a copy of an older one is copied again from www */
export const CIRCULAR_VERSION = 1;
/** how far back the lists are copied (Ben's scope: the last 12 months, then each new one) */
export const CIRCULAR_DAYS = 366;
const MAX_TRIES = 3;
const PREVIEW = 'https://main--dbg-eurex--moved-permanently.aem.page';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/131.0 Safari/537.36';
const KEY_PATH = `${CIRCULAR_LISTS[0].path}/circular-0`;

const refused = (status) => status === 403 || status === 429;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** a reason for /api/status: without URLs or hostnames */
const publicReason = (message) => String(message || '')
  .replace(/https?:\/\/\S+ answered (\d+)/g, 'a page of www.eurex.com answered $1')
  .replace(/https?:\/\/\S+/g, 'a page of www.eurex.com')
  .replace(/www\.eurex\.com answered/g, 'www.eurex.com answered');

const TABLE = `CREATE TABLE IF NOT EXISTS circular_pages (path TEXT PRIMARY KEY, url TEXT NOT NULL,
  lang TEXT NOT NULL, number TEXT, state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, status INTEGER,
  error TEXT, at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, published TEXT, attachments INTEGER)`;
const STATUS_TABLE = `CREATE TABLE IF NOT EXISTS circular_status (id INTEGER PRIMARY KEY CHECK (id = 1),
  at TEXT NOT NULL, ok INTEGER NOT NULL, body TEXT NOT NULL)`;

async function ensure(db) {
  await db.prepare(TABLE).run();
  await db.prepare(STATUS_TABLE).run();
}

async function statusBody(db) {
  try {
    const row = await db.prepare('SELECT body FROM circular_status WHERE id = 1').bind().first();
    return row ? JSON.parse(row.body) : null;
  } catch {
    return null;
  }
}

async function saveStatus(db, at, ok, body) {
  await db.prepare(STATUS_TABLE).run();
  await db.prepare(`INSERT INTO circular_status (id, at, ok, body) VALUES (1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET at = excluded.at, ok = excluded.ok, body = excluded.body`)
    .bind(at, ok ? 1 : 0, JSON.stringify(body)).run();
}

/**
 * the items of the two lists from the last 12 months, newest first per list: { files: [{ name,
 * records: [{ url, lang, title, date }], partial, total, source, lang, failed? }] }. Each page
 * fresh from www.eurex.com, one after the other at least CIRCULAR_GAP_MS apart. A list whose first
 * page www does not answer is a short read with www's answer; both failing throws; a 403 or 429
 * stops the reading.
 */
export async function readCircularLists(fetcher = outbound, {
  clock = Date.now, now = Date.now(), budgetMs = CIRCULAR_LIST_BUDGET_MS, sleep = wait,
} = {}) {
  const files = [];
  const pace = { last: -Infinity };
  let firstError = null;
  const cutoff = new Date(now - CIRCULAR_DAYS * 86400000).toISOString().slice(0, 10);
  const pageOf = (path) => async (u) => {
    const gap = CIRCULAR_GAP_MS - (clock() - pace.last);
    if (gap > 0) await sleep(gap);
    pace.last = clock();
    const resp = await fetcher(u, { headers: { accept: 'text/html', 'user-agent': BROWSER_UA }, cache: 'no-store' });
    if (refused(resp.status)) {
      throw new ApiError(502, 'source-refused', `www.eurex.com answered ${resp.status} for the list ${path}: stopped, tried again at the plan's next run`);
    }
    if (!resp.ok) {
      const e = new ApiError(502, 'source', `${u} answered ${resp.status}`);
      e.www = resp.status;
      throw e;
    }
    return resp.text();
  };
  for (let i = 0; i < CIRCULAR_LISTS.length; i += 1) {
    const { lang, path } = CIRCULAR_LISTS[i];
    let read;
    try {
      // eslint-disable-next-line no-await-in-loop
      read = await readPagedList('eurex-circulars', lang, {
        now, clock, budgetMs, paging: PRESS_PAGING, fetchPage: pageOf(path),
      });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code === 'source-refused') throw e;
      firstError ||= e;
      read = {
        items: [], partial: true, total: null, failed: e.www ?? 502,
      };
    }
    files.push({
      name: path,
      header: ['url', 'lang', 'title', 'date'],
      records: read.items.filter((x) => circularPathOf(x.url) && (!x.date || x.date >= cutoff))
        .map((x) => ({
          url: x.url, lang, title: x.title, date: x.date,
        })),
      partial: read.partial,
      total: read.total,
      ...(read.failed ? { failed: read.failed } : {}),
      source: 'eurex-circulars',
      lang,
    });
  }
  if (firstError && files.every((f) => f.failed)) throw firstError;
  return { files };
}

/**
 * the target's writing: the circulars without a page, copied and published on dbg-eurex;
 * { ok, summary, title, path, error }
 */
export async function writeCirculars(env, {
  rows, files = [], plan, step = () => {}, fetcher = outbound, sleep = wait, clock = Date.now,
  now = new Date(),
}) {
  const db = env.IMPORTS;
  await ensure(db);
  const limit = Number(plan.limit) || null;
  if (!canPublish(env, KEY_PATH)) {
    const error = 'no publish key for dbg-eurex (ADMIN_API_KEY_EUREX): nothing read, nothing written';
    const last = await statusBody(db);
    await saveStatus(db, new Date(now).toISOString(), false, { ...(last || {}), limit, error });
    return { ok: false, error, summary: { checked: rows.length } };
  }
  const started = clock();
  const { results: known } = await db.prepare(`SELECT path, url, lang, state, tries, version, published
    FROM circular_pages`).bind().all();
  // a failed circular is tried again (retry) until MAX_TRIES, then it stays failed
  const stateOf = (r) => {
    if (r.state === 'copied') return r.version >= CIRCULAR_VERSION ? 'copied' : null;
    if (r.state === 'failed') return r.tries >= MAX_TRIES ? 'failed' : 'retry';
    return ['exists', 'released'].includes(r.state) ? r.state : null;
  };
  const done = new Map(known.map((r) => [r.path, stateOf(r)]).filter(([, s]) => s));
  const tries = new Map(known.map((r) => [r.path, r.tries]));
  // an item a list no longer shows still counts (never gone): its row stands in for it
  const seen = new Set(rows.map((r) => circularPathOf(r.url)).filter(Boolean));
  const items = [...rows, ...known.filter((r) => !seen.has(r.path))
    .map((r) => ({ url: r.url, lang: r.lang, date: r.published }))];
  const perRun = Number(plan.perRun) || CIRCULAR_PER_RUN;
  const todo = circularTodo(items, done, { perRun, cap: limit });
  step('todo', {
    total: todo.total, copied: todo.copied, exists: todo.exists, take: todo.take.length, limit,
  });
  let stopped = null;
  let lastWww = -Infinity;
  const count = { copied: 0, exists: 0, failed: 0 };
  let first = null;
  const record = (item, state, extra = {}) => db.prepare(`INSERT INTO circular_pages
    (path, url, lang, number, state, tries, status, error, at, version, published, attachments)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET url = excluded.url, number = COALESCE(excluded.number, circular_pages.number),
    state = excluded.state, tries = excluded.tries, status = excluded.status, error = excluded.error,
    at = excluded.at, version = excluded.version,
    published = COALESCE(excluded.published, circular_pages.published),
    attachments = COALESCE(excluded.attachments, circular_pages.attachments)`)
    .bind(
      item.path,
      item.url,
      item.lang,
      extra.number ?? null,
      state,
      (tries.get(item.path) || 0) + (state === 'failed' ? 1 : 0),
      extra.status ?? null,
      extra.error ?? null,
      new Date(now).toISOString(),
      CIRCULAR_VERSION,
      extra.published ?? null,
      extra.attachments ?? null,
    ).run();
  for (let i = 0; i < todo.take.length && !stopped; i += 1) {
    if (clock() - started > CIRCULAR_BUDGET_MS) break;
    const item = todo.take[i];
    const t0 = clock();
    /* eslint-disable no-await-in-loop */
    const own = await db.prepare('SELECT feed FROM docs WHERE path = ?').bind(item.path).first();
    const there = await fetcher(`${PREVIEW}${item.path}`, { headers: { 'cache-control': 'no-cache' } });
    if (there.status === 200 && own?.feed !== 'circular') {
      await record(item, 'exists', { status: 200 });
      count.exists += 1;
      step('detail', { path: item.path, exists: true });
    } else {
      const gap = CIRCULAR_GAP_MS - (clock() - lastWww);
      if (gap > 0) await sleep(gap);
      lastWww = clock();
      const resp = await fetcher(item.url, { headers: { accept: 'text/html', 'user-agent': BROWSER_UA } });
      if (refused(resp.status)) {
        stopped = `www.eurex.com answered ${resp.status}: stopped after ${count.copied + count.failed} circulars this run, the rest at the plan's next run`;
        step('detail', { path: item.path, www: resp.status, stopped: true });
      } else {
        let page = null;
        let error = resp.ok ? null : `www answered ${resp.status}`;
        if (resp.ok) {
          try {
            page = circularPage({ item, html: await resp.text(), now });
          } catch (e) {
            if (!(e instanceof ApiError)) throw e;
            error = e.message;
          }
        }
        const published = page ? await publishPage(env, page, 'circular', () => {}, fetcher) : null;
        if (published?.ok) {
          await record(item, 'copied', {
            status: 200,
            number: page.number,
            published: page.published,
            attachments: page.attachments.length,
          });
          count.copied += 1;
          first ||= item.path;
        } else {
          await record(item, 'failed', {
            status: published?.preview ?? resp.status,
            error: error || `preview ${published?.preview ?? '-'}, publish ${published?.publish ?? '-'}`,
          });
          count.failed += 1;
        }
        step('detail', {
          path: item.path,
          www: resp.status,
          preview: published?.preview ?? null,
          publish: published?.publish ?? null,
          ms: clock() - t0,
        });
      }
    }
    /* eslint-enable no-await-in-loop */
  }
  const { results: now2 } = await db.prepare('SELECT path, state, tries, version FROM circular_pages').bind().all();
  const states = new Map(now2.map((r) => [r.path, stateOf(r)]).filter(([, st]) => st));
  const after = circularTodo(items, states, { perRun: 0 });
  const short = files.filter((f) => f.partial || f.failed)
    .map((f) => ({ list: `${f.source} ${f.lang}`, read: (f.records || []).length, ...(f.failed ? { failed: f.failed } : {}) }));
  const summary = {
    checked: rows.length,
    added: count.copied,
    changed: 0,
    removed: 0,
    total: after.total,
    copied: after.copied,
    exists: after.exists,
    released: after.released,
    // every circular that failed, also one that will be tried again
    failed: (await db.prepare("SELECT COUNT(*) AS n FROM circular_pages WHERE state = 'failed'").bind().first())?.n ?? 0,
    left: after.left,
    ...(limit ? { limit } : {}),
    ...(stopped ? { stopped: true } : {}),
    ...(short.length ? { partial: short } : {}),
  };
  await saveStatus(db, new Date(now).toISOString(), !stopped, {
    ...summary,
    limit,
    ...(stopped ? { stopped: publicReason(stopped) } : {}),
  });
  return {
    ok: !stopped,
    summary,
    title: `${plan.plan}: ${count.copied} Rundschreiben kopiert (${after.copied} von ${after.total})`,
    path: first,
    ...(stopped ? { error: stopped } : {}),
  };
}

/** the plan's last run (public, /api/status importPlans.circulars), or null when it never ran */
export async function circularStatus(env) {
  if (!env.IMPORTS) return null;
  try {
    const row = await env.IMPORTS.prepare('SELECT at, ok, body FROM circular_status WHERE id = 1').bind().first();
    if (!row) return null;
    const b = JSON.parse(row.body);
    return {
      at: row.at,
      ok: Boolean(row.ok),
      total: b.total ?? null,
      copied: b.copied ?? 0,
      exists: b.exists ?? 0,
      failed: b.failed ?? 0,
      left: b.left ?? null,
      limit: b.limit ?? null,
      ...(b.stopped ? { stopped: b.stopped } : {}),
      ...(b.error ? { error: publicReason(b.error) } : {}),
      ...(Array.isArray(b.partial) && b.partial.length ? { partial: b.partial } : {}),
    };
  } catch {
    return null;
  }
}

registerConnector('eurex-circulars', {
  selfSourced: true,
  accepts: [],
  description: 'our two Eurex circulars lists (EN, DE) as www.eurex.com has them, the last 12 months, read in-process; the source cell names www.eurex.com',
  read: async (file, plan, {
    env, fetcher, clock, sleep,
  } = {}) => {
    try {
      return await readCircularLists(fetcher, {
        ...(clock ? { clock } : {}), ...(sleep ? { sleep } : {}),
      });
    } catch (e) {
      if (e instanceof ApiError && env?.IMPORTS) {
        const last = await statusBody(env.IMPORTS);
        const why = e.code === 'source-refused' ? { stopped: publicReason(e.message) } : { error: publicReason(e.message) };
        const { stopped, error, ...kept } = last || {};
        await saveStatus(env.IMPORTS, new Date().toISOString(), false, { ...kept, ...why });
      }
      throw e;
    }
  },
});
registerTarget('circular-pages', {
  required: ['url', 'lang'],
  description: 'Eurex circulars copied from www.eurex.com and published on dbg-eurex under www\'s path (limit: the pilot\'s cap)',
  write: writeCirculars,
});
