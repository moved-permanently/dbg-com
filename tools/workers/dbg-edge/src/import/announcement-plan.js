/**
 * The IR announcement plan (order 167, plan 9600 of /import-plans): the connector
 * www-announcements reads the three IR lists in both languages from www (the pages /api/news
 * reads), the target announcement-pages copies the detail of every item that has no page yet and
 * publishes it under the item's path (announcements.js), as order 162 publishes its notices: a
 * generated document in D1 docs (feed announcement), served to the admin service by the overlay,
 * previewed and published with the site's key.
 *
 * Polite to www: one detail at a time, at least ANNOUNCEMENT_GAP_MS apart, a browser's user
 * agent; the first 403 or 429 stops the run (the monitor shows the run failed with www's answer)
 * and the plan tries again at its next run. At most perRun details a run (25) and no new one
 * after ANNOUNCEMENT_BUDGET_MS, so the backfill of about 1,000 is spread over the runs; after it,
 * a run reads only what is new in the lists (the state table announcement_pages).
 *
 * Never over a document of the site: before a detail is read, the path is asked on the site's
 * preview (aem.page). A page there that this import did not write (no docs row of feed
 * announcement) is left alone and counted (state exists). A detail www does not answer (404, a
 * page without text) counts as failed and is tried again in later runs, three times at most.
 * Tests: test/announcement-plan.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { readIrList } from '../api/news.js';
import { outbound } from '../outbound.js';
import { ANNOUNCEMENT_LISTS, announcementPage, announcementTodo } from './announcements.js';
import { publishPage } from './publish.js';
import { registerConnector } from './connectors.js';
import { registerTarget } from './plan-targets.js';

export const ANNOUNCEMENT_GAP_MS = 2500;
export const ANNOUNCEMENT_BUDGET_MS = 150000;
export const ANNOUNCEMENT_PER_RUN = 25;
const MAX_TRIES = 3;
const PREVIEW = 'https://main--dbg-com--moved-permanently.aem.page';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/131.0 Safari/537.36';

const TABLE = `CREATE TABLE IF NOT EXISTS announcement_pages (path TEXT PRIMARY KEY, url TEXT NOT NULL,
  source TEXT NOT NULL, lang TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  status INTEGER, error TEXT, at TEXT NOT NULL)`;
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare(TABLE).run();
  ready.add(db);
}

const refused = (status) => status === 403 || status === 429;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * the items of the six lists, newest first per list: [{ url, source, lang, title, date }]; a
 * list page is cached 15 minutes (the news API reads the same); a 403 or 429 stops the reading
 */
export async function readAnnouncementLists(fetcher = outbound) {
  const files = [];
  // one list after the other, each page after the one before (polite to www)
  for (let i = 0; i < ANNOUNCEMENT_LISTS.length; i += 1) {
    const { source, lang, path } = ANNOUNCEMENT_LISTS[i];
    // eslint-disable-next-line no-await-in-loop
    const read = await readIrList(source, lang, {
      fetchPage: async (u) => {
        const resp = await fetcher(u, {
          headers: { accept: 'text/html', 'user-agent': BROWSER_UA },
          cf: { cacheTtl: 900, cacheEverything: true },
        });
        if (refused(resp.status)) {
          throw new ApiError(502, 'source-refused', `www.deutsche-boerse.com answered ${resp.status} for the list ${path}: stopped, tried again at the plan's next run`);
        }
        if (!resp.ok) throw new ApiError(502, 'source', `${u} answered ${resp.status}`);
        return resp.text();
      },
    });
    files.push({
      name: path,
      header: ['url', 'source', 'lang', 'title', 'date'],
      records: read.items.map((item) => ({
        url: item.url, source, lang, title: item.title, date: item.date,
      })),
      partial: read.partial,
      total: read.total,
    });
  }
  return { files };
}

/**
 * the target's writing: the details without a page, copied and published; { ok, summary, title,
 * path, error } (ok false with www's answer when www refused)
 */
export async function writeAnnouncements(env, {
  rows, plan, step = () => {}, fetcher = outbound, sleep = wait, clock = Date.now, now = new Date(),
}) {
  const db = env.IMPORTS;
  await ensure(db);
  const started = clock();
  const { results: known } = await db.prepare('SELECT path, state, tries FROM announcement_pages').bind().all();
  const done = new Map(known
    .filter((r) => r.state !== 'failed' || r.tries >= MAX_TRIES)
    .map((r) => [r.path, r.state]));
  const tries = new Map(known.map((r) => [r.path, r.tries]));
  const limit = Number(plan.limit) || null;
  const todo = announcementTodo(rows, done, {
    perRun: Number(plan.perRun) || ANNOUNCEMENT_PER_RUN, perList: limit,
  });
  step('todo', {
    total: todo.total, copied: todo.copied, exists: todo.exists, take: todo.take.length, limit,
  });
  const record = (item, state, status = null, error = null) => db.prepare(`INSERT INTO announcement_pages
    (path, url, source, lang, state, tries, status, error, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET url = excluded.url, state = excluded.state, tries = excluded.tries,
    status = excluded.status, error = excluded.error, at = excluded.at`)
    .bind(item.path, item.url, item.source, item.lang, state, (tries.get(item.path) || 0)
      + (state === 'failed' ? 1 : 0), status, error, new Date(now).toISOString()).run();
  const count = { copied: 0, exists: 0, failed: 0 };
  let stopped = null;
  let lastWww = -Infinity;
  let first = null;
  for (let i = 0; i < todo.take.length && !stopped; i += 1) {
    const item = todo.take[i];
    if (clock() - started > ANNOUNCEMENT_BUDGET_MS) break;
    const t0 = clock();
    /* eslint-disable no-await-in-loop */
    const own = await db.prepare('SELECT feed FROM docs WHERE path = ?').bind(item.path).first();
    const there = await fetcher(`${PREVIEW}${item.path}`, { headers: { 'cache-control': 'no-cache' } });
    if (there.status === 200 && own?.feed !== 'announcement') {
      await record(item, 'exists', 200);
      count.exists += 1;
      step('detail', { path: item.path, exists: true });
    } else {
      const gap = ANNOUNCEMENT_GAP_MS - (clock() - lastWww);
      if (gap > 0) await sleep(gap);
      lastWww = clock();
      const resp = await fetcher(item.url, { headers: { accept: 'text/html', 'user-agent': BROWSER_UA } });
      if (refused(resp.status)) {
        stopped = `www.deutsche-boerse.com answered ${resp.status}: stopped after ${count.copied + count.failed} details this run, the rest at the plan's next run`;
        step('detail', { path: item.path, www: resp.status, stopped: true });
      } else {
        let page = null;
        let error = resp.ok ? null : `www answered ${resp.status}`;
        if (resp.ok) {
          try {
            page = announcementPage({ item, html: await resp.text(), now });
          } catch (e) {
            if (!(e instanceof ApiError)) throw e;
            error = e.message;
          }
        }
        const published = page ? await publishPage(env, page, 'announcement', () => {}, fetcher) : null;
        if (published?.ok) {
          await record(item, 'copied', 200);
          count.copied += 1;
          first ||= item.path;
        } else {
          const why = error || `preview ${published?.preview ?? '-'}, publish ${published?.publish ?? '-'}`;
          await record(item, 'failed', published?.preview ?? resp.status, why);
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
  const copied = todo.copied + count.copied;
  const exists = todo.exists + count.exists;
  const failedBefore = known.filter((r) => r.state === 'failed').length;
  const summary = {
    checked: rows.length,
    added: count.copied,
    changed: 0,
    removed: 0,
    total: todo.total,
    copied,
    exists,
    failed: failedBefore + count.failed,
    left: todo.total - copied - exists,
    ...(limit ? { limit } : {}),
    ...(stopped ? { stopped: true } : {}),
  };
  const title = `${plan.plan}: ${count.copied} Mitteilungen übernommen, ${copied} von ${todo.total}`
    + `${exists ? ` (${exists} schon vorhanden)` : ''}`;
  return {
    ok: !stopped, summary, title, path: first, ...(stopped ? { error: stopped } : {}),
  };
}

/** the readiness figures: { copied, exists, failed, total } from the state table, or null */
export async function announcementCounts(env) {
  if (!env.IMPORTS) return null;
  try {
    const { results } = await env.IMPORTS.prepare(`SELECT state, COUNT(*) AS n FROM announcement_pages
      GROUP BY state`).bind().all();
    const by = Object.fromEntries((results || []).map((r) => [r.state, r.n]));
    return { copied: by.copied || 0, exists: by.exists || 0, failed: by.failed || 0 };
  } catch {
    return null;
  }
}

registerConnector('www-announcements', {
  selfSourced: true,
  accepts: [],
  description: 'the three IR lists of www (ad-hoc, voting rights, other regulatory; DE and EN), read in-process; the source cell names www',
  read: async (file, plan, { fetcher } = {}) => readAnnouncementLists(fetcher),
});
registerTarget('announcement-pages', {
  required: ['url', 'source', 'lang'],
  description: 'IR announcement details copied from www and published under the list item\'s path (limit: the pilot\'s cap per list)',
  write: writeAnnouncements,
});
