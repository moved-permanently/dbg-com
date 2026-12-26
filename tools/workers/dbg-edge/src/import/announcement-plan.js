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
import { readIrList, showcasePath } from '../api/news.js';
import { outbound } from '../outbound.js';
import {
  ANNOUNCEMENT_LISTS, announcementPage, announcementTodo, announcementPathOf, announcementKind,
  listReads, shortReadCounts, parseSitemap, sitemapAnnouncements, sitemapTodo, goneStatus,
  withSignupTeaser, refreshTodo, withShareImage, announcementDate, toplineOf,
} from './announcements.js';
import { publishPage } from './publish.js';
import { readCopies, logRoom, MAX_LOG_PAGES } from '../changes-copy.js';
import { registerConnector } from './connectors.js';
import { registerTarget } from './plan-targets.js';
import { announcementTitle } from './run-titles.js';

export const ANNOUNCEMENT_GAP_MS = 2500;
export const ANNOUNCEMENT_BUDGET_MS = 150000;
export const ANNOUNCEMENT_PER_RUN = 25;
/**
 * the time each list may take to read: the visitor's 6 s cut the long lists in the cron (the first
 * backfill run saw 964 of 999); since order 190 the pages come fresh from www at the plan's pace
 * (ANNOUNCEMENT_GAP_MS apart), so the seven pages of a voting-rights list need about 30 s
 */
export const ANNOUNCEMENT_LIST_BUDGET_MS = 60000;
/**
 * the page's version. 2: tables fit the phone unless www nests them in its layout table, and the
 * notice text at www's 17/23 on phones (the pilot of 3 Dec 2026 ran with 1). 3 (order 190): the
 * IR sign-up teaser www shows above its footer, as the page's last section. 4 (order 190): the
 * default share image set in the metadata (the teaser's picture had become the page's og:image).
 */
export const ANNOUNCEMENT_VERSION = 4;
/**
 * the oldest version whose text is current: a page copied before it is copied again (read from
 * www once more, our own pages only); one from it on counts as copied, and with the plan's refresh
 * column gets what the later versions add from its stored copy, without reading www (order 190)
 */
export const ANNOUNCEMENT_TEXT_VERSION = 2;
/** the most copies one run refreshes (no www read: the stored copy, previewed and published) */
export const REFRESH_PER_RUN = 50;
const MAX_TRIES = 3;
const PREVIEW = 'https://main--dbg-com--moved-permanently.aem.page';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/131.0 Safari/537.36';

/** order 190: www's group sitemaps, read once (an index per language, then each file it lists) */
export const SITEMAP_INDEXES = ['de', 'en']
  .map((lang) => `https://www.deutsche-boerse.com/service/sitemap/dbg-${lang}/sitemap_index.xml`);
const SITEMAP_TABLE = `CREATE TABLE IF NOT EXISTS announcement_sitemap (path TEXT PRIMARY KEY, url TEXT NOT NULL,
  source TEXT NOT NULL, lang TEXT NOT NULL, id INTEGER NOT NULL)`;

const TABLE = `CREATE TABLE IF NOT EXISTS announcement_pages (path TEXT PRIMARY KEY, url TEXT NOT NULL,
  source TEXT NOT NULL, lang TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  status INTEGER, error TEXT, at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1)`;
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare(TABLE).run();
  // the table of the first pilot run had no version column (its pages are version 1); order 190
  // adds where an item came from (list, or sitemap: www's sitemaps only)
  const columns = ['version INTEGER NOT NULL DEFAULT 1', "origin TEXT NOT NULL DEFAULT 'list'", 'refreshed TEXT',
    'published TEXT'];
  for (let i = 0; i < columns.length; i += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await db.prepare(`ALTER TABLE announcement_pages ADD COLUMN ${columns[i]}`).run();
    } catch (e) {
      if (!/duplicate column/i.test(String(e?.message || e))) throw e;
    }
  }
  await db.prepare(SITEMAP_TABLE).run();
  ready.add(db);
}

const refused = (status) => status === 403 || status === 429;

/** a reason for /api/status: without URLs or hostnames (www's pages are named, not linked) */
export const publicReason = (message) => String(message || '')
  .replace(/www\.deutsche-boerse\.com answered (\d+) for the list \S+/g, 'www answered $1 for a list page')
  .replace(/https?:\/\/\S+ answered (\d+)/g, 'a list page of www answered $1')
  .replace(/https?:\/\/\S+/g, 'a page of www')
  .replace(/www\.deutsche-boerse\.com/g, 'www');
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const STATUS_TABLE = `CREATE TABLE IF NOT EXISTS announcement_status (id INTEGER PRIMARY KEY CHECK (id = 1),
  at TEXT NOT NULL, ok INTEGER NOT NULL, body TEXT NOT NULL)`;

/** the last run's figures, for /api/status (counts and www's answer only) */
async function saveStatus(db, at, ok, body) {
  await db.prepare(STATUS_TABLE).run();
  await db.prepare(`INSERT INTO announcement_status (id, at, ok, body) VALUES (1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET at = excluded.at, ok = excluded.ok, body = excluded.body`)
    .bind(at, ok ? 1 : 0, JSON.stringify(body)).run();
}

/**
 * the items of the six lists, newest first per list: [{ url, source, lang, title, date }]. Each
 * page fresh from www (order 190: the 15-minute edge cache of each page on its own mixed moments
 * when www changed a list, and an item at a page break was on neither page), one after the other
 * at least ANNOUNCEMENT_GAP_MS apart. A list whose first page www does not answer is a short read
 * of that list with www's answer (failed); all six failing throws; a 403 or 429 stops the reading.
 */
export async function readAnnouncementLists(fetcher = outbound, {
  clock = Date.now, now = Date.now(), budgetMs = ANNOUNCEMENT_LIST_BUDGET_MS, sleep = wait,
} = {}) {
  const files = [];
  const pace = { last: -Infinity };
  let firstError = null;
  /** one list page, fresh, at the plan's pace; the list's path names a refusal */
  const pageOf = (path) => async (u) => {
    const gap = ANNOUNCEMENT_GAP_MS - (clock() - pace.last);
    if (gap > 0) await sleep(gap);
    pace.last = clock();
    const resp = await fetcher(u, {
      headers: { accept: 'text/html', 'user-agent': BROWSER_UA },
      cache: 'no-store',
    });
    if (refused(resp.status)) {
      throw new ApiError(502, 'source-refused', `www.deutsche-boerse.com answered ${resp.status} for the list ${path}: stopped, tried again at the plan's next run`);
    }
    if (!resp.ok) {
      const e = new ApiError(502, 'source', `${u} answered ${resp.status}`);
      e.www = resp.status;
      throw e;
    }
    return resp.text();
  };
  // one list after the other, each page after the one before (polite to www)
  for (let i = 0; i < ANNOUNCEMENT_LISTS.length; i += 1) {
    const { source, lang, path } = ANNOUNCEMENT_LISTS[i];
    let read;
    try {
      // eslint-disable-next-line no-await-in-loop
      read = await readIrList(source, lang, {
        clock,
        now,
        budgetMs,
        fetchPage: pageOf(path),
      });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code === 'source-refused') throw e;
      // the first page of this list: a short read of it, the other lists are read (order 190)
      firstError ||= e;
      read = {
        items: [], partial: true, total: null, failed: e.www ?? 502,
      };
    }
    files.push({
      name: path,
      header: ['url', 'source', 'lang', 'title', 'date'],
      records: read.items.map((item) => ({
        url: item.url, source, lang, title: item.title, date: item.date,
      })),
      partial: read.partial,
      total: read.total,
      ...(read.failed ? { failed: read.failed } : {}),
      // order 184: which list, so a short read can be named
      source,
      lang,
    });
  }
  if (firstError && files.every((f) => f.failed)) throw firstError;
  return { files };
}

/**
 * www's group sitemaps (order 190), read once: each language's index, then each file it lists (gzip
 * or plain XML); { items (sitemapAnnouncements), files, addresses } or { stopped } at a 403 or 429.
 * `wwwFetch` keeps the plan's pace (one request at a time, 2.5 s apart, a browser's user agent).
 */
export async function readSitemaps(wwwFetch) {
  const urls = [];
  let files = 0;
  const read = async (url) => {
    const resp = await wwwFetch(url.replace(/^http:/, 'https:'), { headers: { accept: 'application/xml' } });
    if (refused(resp.status)) return { stopped: `www.deutsche-boerse.com answered ${resp.status} for a sitemap: stopped, tried again at the plan's next run` };
    if (!resp.ok) return { failed: `www.deutsche-boerse.com answered ${resp.status} for a sitemap: read again at the plan's next run` };
    const bytes = new Uint8Array(await resp.arrayBuffer());
    const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
    const text = gz
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
      : new TextDecoder().decode(bytes);
    return { xml: parseSitemap(text) };
  };
  for (let i = 0; i < SITEMAP_INDEXES.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const index = await read(SITEMAP_INDEXES[i]);
    if (index.stopped || index.failed) return index;
    for (let k = 0; k < index.xml.sitemaps.length; k += 1) {
      // eslint-disable-next-line no-await-in-loop
      const file = await read(index.xml.sitemaps[k]);
      if (file.stopped || file.failed) return file;
      files += 1;
      urls.push(...file.xml.urls);
    }
  }
  return { items: sitemapAnnouncements(urls), files, addresses: urls.length };
}

/** the stored body of the last run (with lastFull, order 184), or null */
async function statusBody(db) {
  try {
    const row = await db.prepare('SELECT body FROM announcement_status WHERE id = 1').bind().first();
    return row ? JSON.parse(row.body) : null;
  } catch (e) {
    return null;
  }
}

const refreshOn = (plan) => plan.refresh !== undefined && plan.refresh !== null && plan.refresh !== '';
const refreshCap = (plan) => (plan.refresh === 'all' ? null : Number(plan.refresh));

/**
 * the copies of an older page version whose text is current get what the later versions add
 * (order 190: the IR sign-up teaser in version 3, the default share image in version 4) from their
 * stored copy, previewed and published: no www read. Only with the plan's refresh column (a cap
 * over every copy ever refreshed, or all), at most REFRESH_PER_RUN a run, none started after the
 * budget, none while the change log has no room. `which` picks the rows of this pass (the copies of
 * version 3 go before the run's copies, the rest after them). { refreshed, failed, waiting }
 */
async function refreshCopies(env, {
  plan, stopped, started, clock, fetcher, step, which = () => true, perRun = REFRESH_PER_RUN,
}) {
  const done = { refreshed: 0, failed: 0, waiting: null };
  if (!refreshOn(plan) || stopped || perRun <= 0) return done;
  const db = env.IMPORTS;
  const { results } = await db.prepare(`SELECT path, lang, state, version, origin, refreshed
    FROM announcement_pages`).bind().all();
  const todo = refreshTodo((results || []).filter(which), {
    from: ANNOUNCEMENT_TEXT_VERSION, to: ANNOUNCEMENT_VERSION, perRun, cap: refreshCap(plan),
  });
  if (!todo.take.length) return done;
  // each refresh adds log entries to the 24 h window /api/changes reads (at most MAX_LOG_PAGES
  // pages): none this run while the change log's last full read leaves no room (order 190)
  const log = logRoom((await readCopies(env))?.['dbg-com']);
  if (!log.room) {
    step('refresh', { waiting: 'change log', logPages: log.pages });
    return { ...done, waiting: { logPages: log.pages, maxPages: MAX_LOG_PAGES } };
  }
  for (let i = 0; i < todo.take.length; i += 1) {
    if (clock() - started > ANNOUNCEMENT_BUDGET_MS) break;
    const x = todo.take[i];
    /* eslint-disable no-await-in-loop */
    const doc = await db.prepare('SELECT title, html FROM docs WHERE path = ? AND feed = ?')
      .bind(x.path, 'announcement').first();
    if (doc) {
      const html = withShareImage(withSignupTeaser(doc.html, x.lang));
      const published = await publishPage(env, { path: x.path, title: doc.title, html }, 'announcement', () => {}, fetcher);
      if (published.ok) {
        // the time of the publish: /api/changes leaves the publish out by it
        await db.prepare('UPDATE announcement_pages SET version = ?, refreshed = ? WHERE path = ?')
          .bind(ANNOUNCEMENT_VERSION, new Date().toISOString(), x.path).run();
        done.refreshed += 1;
      } else done.failed += 1;
      step('refresh', { path: x.path, preview: published.preview ?? null, publish: published.publish ?? null });
    }
    /* eslint-enable no-await-in-loop */
  }
  return done;
}

/** the refresh figures after the run: { total, refreshed, failed, left, cap, waiting } or null */
async function refreshFigures(db, plan, passes) {
  if (!refreshOn(plan)) return null;
  const { results } = await db.prepare(`SELECT path, lang, state, version, origin, refreshed
    FROM announcement_pages`).bind().all();
  const t = refreshTodo(results || [], {
    from: ANNOUNCEMENT_TEXT_VERSION, to: ANNOUNCEMENT_VERSION, perRun: 0,
  });
  const waiting = passes.map((p) => p.waiting).find(Boolean);
  return {
    total: t.total,
    refreshed: t.refreshed,
    failed: passes.reduce((n, p) => n + p.failed, 0),
    left: t.left,
    cap: refreshCap(plan),
    ...(waiting ? { waiting } : {}),
  };
}

/**
 * the copies' dates (order 190): www's date line of each stored copy that has none yet, as an ISO
 * date in announcement_pages.published (search shows an announcement under it), or '' when it
 * holds no date it can read (so it is not read again); D1 only, at most 500 a run
 */
async function datePages(db) {
  const { results } = await db.prepare(`SELECT p.path, d.html FROM announcement_pages p
    JOIN docs d ON d.path = p.path WHERE p.published IS NULL AND d.feed IN ('announcement', 'announcement-released')
    LIMIT 500`).bind().all();
  const dated = (results || []).map((r) => [r.path, announcementDate(toplineOf(r.html)) || '']);
  for (let i = 0; i < dated.length; i += 100) {
    // eslint-disable-next-line no-await-in-loop
    await db.batch(dated.slice(i, i + 100).map(([path, d]) => db.prepare('UPDATE announcement_pages SET published = ? WHERE path = ?').bind(d, path)));
  }
  return dated.length;
}

/**
 * the target's writing: the details without a page, copied and published; { ok, summary, title,
 * path, error } (ok false with www's answer when www refused)
 */
export async function writeAnnouncements(env, {
  rows, files = [], plan, step = () => {}, fetcher = outbound, sleep = wait, clock = Date.now,
  now = new Date(),
}) {
  const db = env.IMPORTS;
  await ensure(db);
  const started = clock();
  const { results: known } = await db.prepare(`SELECT path, state, tries, version, source, lang, origin
    FROM announcement_pages`).bind().all();
  // order 184: the lists this run read only partly, against their last full read
  const previous = await statusBody(db);
  const reads = listReads(files, previous?.lastFull || {});
  // done: a page of the site (exists), one copied by this version, one that failed too often
  const done = new Map(known
    .filter((r) => (r.state === 'copied' ? r.version >= ANNOUNCEMENT_TEXT_VERSION
      : r.state === 'exists' || r.state === 'released' || r.tries >= MAX_TRIES))
    .map((r) => [r.path, r.state]));
  const tries = new Map(known.map((r) => [r.path, r.tries]));
  const limit = Number(plan.limit) || null;
  const perRun = Number(plan.perRun) || ANNOUNCEMENT_PER_RUN;
  const todo = announcementTodo(rows, done, { perRun, perList: limit });
  let stopped = null;
  let lastWww = -Infinity;
  /** one www request at a time, at least ANNOUNCEMENT_GAP_MS after the one before */
  const wwwFetch = async (url, init = {}) => {
    const gap = ANNOUNCEMENT_GAP_MS - (clock() - lastWww);
    if (gap > 0) await sleep(gap);
    lastWww = clock();
    return fetcher(url, { ...init, headers: { 'user-agent': BROWSER_UA, ...(init.headers || {}) } });
  };
  // order 190: the items only www's sitemaps list, when the plan's sitemap column is set
  const sitemapOn = plan.sitemap !== undefined && plan.sitemap !== null && plan.sitemap !== '';
  let sitemapItems = [];
  let sitemapReadAt = previous?.sitemapReadAt || null;
  let sitemapFailed = null;
  if (sitemapOn && !sitemapReadAt) {
    // kept addresses are read, whatever the status says (a status saved without the read time)
    const kept = await db.prepare('SELECT COUNT(*) AS n FROM announcement_sitemap').bind().first();
    if (kept?.n > 0) sitemapReadAt = new Date(now).toISOString();
  }
  if (sitemapOn && !sitemapReadAt) {
    const read = await readSitemaps(wwwFetch);
    if (read.stopped) stopped = read.stopped;
    else if (read.failed) {
      // the list items are still copied; the sitemaps are read at the next run
      sitemapFailed = read.failed;
      step('sitemap', { failed: publicReason(read.failed) });
    } else {
      if (read.items.length) {
        await db.batch(read.items.map((x) => db.prepare(`INSERT INTO announcement_sitemap (path, url, source, lang, id)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT(path) DO NOTHING`).bind(x.path, x.url, x.source, x.lang, x.id)));
      }
      sitemapReadAt = new Date(now).toISOString();
      step('sitemap', { files: read.files, addresses: read.addresses, announcements: read.items.length });
    }
  }
  if (sitemapOn && sitemapReadAt) {
    const { results } = await db.prepare('SELECT path, url, source, lang, id FROM announcement_sitemap').bind().all();
    sitemapItems = results || [];
  }
  // a list item, also one a short read did not show, is never a sitemap item
  const listPaths = new Set([
    ...rows.map((r) => showcasePath(r.url)?.path).filter(Boolean),
    ...known.filter((r) => (r.origin || 'list') !== 'sitemap').map((r) => r.path),
  ]);
  const sitemapDone = new Map(known
    .filter((r) => (r.state === 'copied' ? r.version >= ANNOUNCEMENT_TEXT_VERSION
      : ['exists', 'released', 'gone'].includes(r.state) || r.tries >= MAX_TRIES))
    .map((r) => [r.path, r.state === 'failed' ? 'failed' : r.state]));
  const sitemapCap = plan.sitemap === 'all' ? null : Number(plan.sitemap);
  const sitemapPlan = sitemapOn && !stopped ? sitemapTodo(sitemapItems, sitemapDone, listPaths, {
    perRun: Math.max(0, perRun - todo.take.length), cap: sitemapCap,
  }) : null;
  step('todo', {
    total: todo.total,
    copied: todo.copied,
    exists: todo.exists,
    take: todo.take.length,
    limit,
    ...(sitemapPlan ? { sitemap: { take: sitemapPlan.take.length, left: sitemapPlan.left } } : {}),
  });
  const record = (item, state, status = null, error = null, published = null) => db.prepare(`INSERT INTO announcement_pages
    (path, url, source, lang, state, tries, status, error, at, version, origin, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET url = excluded.url, state = excluded.state, tries = excluded.tries,
    status = excluded.status, error = excluded.error, at = excluded.at, version = excluded.version,
    published = COALESCE(excluded.published, announcement_pages.published)`)
    .bind(
      item.path,
      item.url,
      item.source,
      item.lang,
      state,
      (tries.get(item.path) || 0) + (state === 'failed' ? 1 : 0),
      status,
      error,
      new Date(now).toISOString(),
      ANNOUNCEMENT_VERSION,
      item.fromSitemap ? 'sitemap' : 'list',
      published,
    ).run();
  const count = {
    copied: 0, exists: 0, failed: 0, gone: 0,
  };
  const fromSitemap = {
    copied: 0, exists: 0, failed: 0, gone: 0,
  };
  let first = null;
  const sitemapTake = (sitemapPlan?.take || []).map((x) => ({ ...x, fromSitemap: true }));
  const queue = [...todo.take, ...sitemapTake];
  // order 190: the copies of version 3 (the teaser's picture as share image) before the copies
  const firstPass = await refreshCopies(env, {
    plan,
    stopped,
    started,
    clock,
    fetcher,
    step,
    which: (r) => r.version === ANNOUNCEMENT_VERSION - 1,
  });
  for (let i = 0; i < queue.length && !stopped; i += 1) {
    const item = queue[i];
    const tally = item.fromSitemap ? fromSitemap : count;
    if (clock() - started > ANNOUNCEMENT_BUDGET_MS) break;
    const t0 = clock();
    /* eslint-disable no-await-in-loop */
    const own = await db.prepare('SELECT feed FROM docs WHERE path = ?').bind(item.path).first();
    const there = await fetcher(`${PREVIEW}${item.path}`, { headers: { 'cache-control': 'no-cache' } });
    if (there.status === 200 && own?.feed !== 'announcement') {
      await record(item, 'exists', 200);
      tally.exists += 1;
      step('detail', { path: item.path, exists: true, ...(item.fromSitemap ? { sitemap: true } : {}) });
    } else {
      // a sitemap item's redirect is seen, not followed: it means the page is gone (order 190)
      const resp = await wwwFetch(item.url, {
        headers: { accept: 'text/html' }, ...(item.fromSitemap ? { redirect: 'manual' } : {}),
      });
      if (refused(resp.status)) {
        stopped = `www.deutsche-boerse.com answered ${resp.status}: stopped after ${count.copied + count.failed + fromSitemap.copied + fromSitemap.failed} details this run, the rest at the plan's next run`;
        step('detail', { path: item.path, www: resp.status, stopped: true });
      } else if (item.fromSitemap && goneStatus(resp.status)) {
        await record(item, 'gone', resp.status);
        tally.gone += 1;
        step('detail', {
          path: item.path, www: resp.status, gone: true, sitemap: true,
        });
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
          await record(item, 'copied', 200, null, page.published);
          tally.copied += 1;
          first ||= item.path;
        } else {
          const why = error || `preview ${published?.preview ?? '-'}, publish ${published?.publish ?? '-'}`;
          await record(item, 'failed', published?.preview ?? resp.status, why);
          tally.failed += 1;
        }
        step('detail', {
          path: item.path,
          www: resp.status,
          preview: published?.preview ?? null,
          publish: published?.publish ?? null,
          ms: clock() - t0,
          ...(item.fromSitemap ? { sitemap: true } : {}),
        });
      }
    }
    /* eslint-enable no-await-in-loop */
  }
  // order 190: the other older copies after the run's copies (only with the refresh column)
  const lastPass = await refreshCopies(env, {
    plan,
    stopped,
    started,
    clock,
    fetcher,
    step,
    perRun: REFRESH_PER_RUN - firstPass.refreshed - firstPass.failed,
  });
  const refresh = await refreshFigures(db, plan, [firstPass, lastPass]);
  // order 190: every copy's date from its stored copy (search shows it), D1 only
  await datePages(db);
  // a short list's missing items are not gone (order 184): its known pages count by their state,
  // its total stays that of the last full read; nothing of them is read, written or removed
  const shortKeys = new Set(reads.short.map((x) => x.list));
  const seen = new Set(rows.map((r) => showcasePath(r.url)?.path).filter(Boolean));
  // per list (order 190: each short list adds at most what it is missing)
  const unseen = {};
  known.filter((r) => (r.origin || 'list') !== 'sitemap' && shortKeys.has(`${r.source} ${r.lang}`)
    && !seen.has(r.path)).forEach((r) => {
    const key = `${r.source} ${r.lang}`;
    unseen[key] ||= { copied: 0, exists: 0, released: 0 };
    const u = unseen[key];
    if (r.state === 'copied' && r.version >= ANNOUNCEMENT_TEXT_VERSION) u.copied += 1;
    if (r.state === 'exists' || r.state === 'released') u[r.state] += 1;
  });
  const counts = shortReadCounts({
    total: todo.total,
    copied: todo.copied + count.copied,
    exists: todo.exists + count.exists,
    released: todo.released,
  }, reads.short, unseen);
  const { copied, exists } = counts;
  const failedBefore = known.filter((r) => r.state === 'failed' && (r.origin || 'list') !== 'sitemap').length;
  // the sitemap items' figures after this run, apart from the list items (order 190)
  let sitemap = null;
  if (sitemapOn && sitemapReadAt) {
    const after = new Map(sitemapDone);
    const { results: now2 } = await db.prepare(`SELECT path, state, tries, version FROM announcement_pages
      WHERE origin = 'sitemap'`).bind().all();
    (now2 || []).forEach((r) => {
      if (r.state === 'copied' && r.version >= ANNOUNCEMENT_TEXT_VERSION) after.set(r.path, 'copied');
      else if (['exists', 'released', 'gone'].includes(r.state)) after.set(r.path, r.state);
      else if (r.state === 'failed' && r.tries >= MAX_TRIES) after.set(r.path, 'failed');
    });
    const t = sitemapTodo(sitemapItems, after, listPaths, { perRun: 0 });
    const {
      total, copied: c, exists: x, released, gone, failed, left,
    } = t;
    sitemap = {
      total,
      copied: c,
      exists: x,
      released,
      gone,
      failed,
      left,
      cap: sitemapCap,
      read: sitemapItems.length,
    };
  }
  const summary = {
    checked: rows.length,
    added: count.copied,
    changed: 0,
    removed: 0,
    total: counts.total,
    copied,
    exists,
    released: counts.released,
    failed: failedBefore + count.failed,
    left: counts.left,
    ...(limit ? { limit } : {}),
    ...(stopped ? { stopped: true } : {}),
    ...(reads.short.length ? { partial: reads.short } : {}),
    ...(sitemap ? { sitemap } : {}),
    ...(refresh ? { refresh } : {}),
  };
  if (reads.short.length) step('partial', { lists: reads.short });
  const why = stopped || sitemapFailed;
  await saveStatus(db, new Date(now).toISOString(), !why, {
    ...summary,
    limit,
    lastFull: reads.lastFull,
    ...(sitemapReadAt ? { sitemapReadAt } : {}),
    ...(why ? { stopped: publicReason(why) } : {}),
  });
  // a German sentence, German counts (run-titles.js, order 168c)
  const title = announcementTitle(plan.plan, {
    run: count.copied, copied, total: counts.total, exists,
  });
  return {
    ok: !why, summary, title, path: first, ...(why ? { error: why } : {}),
  };
}

/**
 * the plan's last run (public, in /api/status importPlans.announcements): { at, ok, total,
 * copied, exists, failed, left, limit, stopped }, or null when it never ran
 */
export async function announcementStatus(env) {
  if (!env.IMPORTS) return null;
  try {
    const row = await env.IMPORTS.prepare('SELECT at, ok, body FROM announcement_status WHERE id = 1')
      .bind().first();
    if (!row) return null;
    const b = JSON.parse(row.body);
    return {
      at: row.at,
      ok: Boolean(row.ok),
      total: b.total ?? null,
      copied: b.copied ?? 0,
      exists: b.exists ?? 0,
      released: b.released ?? 0,
      failed: b.failed ?? 0,
      left: b.left ?? null,
      limit: b.limit ?? null,
      ...(b.stopped ? { stopped: b.stopped } : {}),
      ...(b.error ? { error: b.error } : {}),
      // order 184: the lists the last run read only partly (the counts hold their last full read)
      ...(Array.isArray(b.partial) && b.partial.length ? { partial: b.partial } : {}),
      // order 190: the items only www's sitemaps list, apart from the list items
      ...(b.sitemap ? { sitemap: b.sitemap } : {}),
      // order 190: the copies of the older page version that get the IR sign-up teaser
      ...(b.refresh ? { refresh: b.refresh } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * hands one copied announcement back to editors, or takes it back (order 167b): { path, state,
 * copy, by, at }. The hand-back runs after its DA document is there (take-out.js).
 * Hand back: the path's state becomes released (the plan never takes it again) and the stored copy
 * is marked announcement-released, so the overlay answers 404 for the path and the admin service
 * previews the DA document there. Nothing is previewed, published or unpublished here: the editor
 * previews and publishes the DA document; until then the last preview and live stay as they are.
 * Undo leaves the DA document alone.
 * Undo: the copy is the plan's again (feed announcement) at page version 0, so the next run copies
 * it anew from www; without a stored copy the path is forgotten and the next run decides (a page
 * of the site there counts as exists and is never written).
 */
export async function releaseAnnouncement(env, input, by, { undo = false, now = new Date() } = {}) {
  const path = announcementPathOf(input);
  if (!path) throw new ApiError(400, 'refused', 'not an IR announcement detail: give its showcase or www address, or its path');
  const db = env.IMPORTS;
  await ensure(db);
  const kind = announcementKind(path);
  const at = new Date(now).toISOString();
  const row = await db.prepare('SELECT state FROM announcement_pages WHERE path = ?').bind(path).first();
  if (undo) {
    if (row?.state !== 'released') throw new ApiError(409, 'conflict', `${path} is not out of the feed`);
    const copy = await db.prepare('SELECT path FROM docs WHERE path = ? AND feed = ?').bind(path, 'announcement-released').first();
    await db.batch(copy ? [
      db.prepare('UPDATE docs SET feed = ? WHERE path = ? AND feed = ?').bind('announcement', path, 'announcement-released'),
      db.prepare(`UPDATE announcement_pages SET state = 'copied', version = 0, tries = 0, error = ?, at = ?
        WHERE path = ?`).bind(`taken back by ${by}`, at, path),
    ] : [db.prepare('DELETE FROM announcement_pages WHERE path = ?').bind(path)]);
    return {
      path, state: copy ? 'copied' : 'new', copy: Boolean(copy), by, at,
    };
  }
  const copy = await db.prepare('SELECT feed FROM docs WHERE path = ? AND feed IN (?, ?)')
    .bind(path, 'announcement', 'announcement-released').first();
  await db.batch([
    db.prepare(`INSERT INTO announcement_pages (path, url, source, lang, state, tries, status, error, at, version)
      VALUES (?, '', ?, ?, 'released', 0, NULL, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET state = 'released', error = excluded.error, at = excluded.at`)
      .bind(path, kind.source, kind.lang, `handed back by ${by}`, at, ANNOUNCEMENT_VERSION),
    db.prepare('UPDATE docs SET feed = ? WHERE path = ? AND feed = ?').bind('announcement-released', path, 'announcement'),
  ]);
  return {
    path, state: 'released', copy: Boolean(copy), by, at,
  };
}

/** the paths handed back to editors, newest first: [{ path, by, at }] */
export async function releasedAnnouncements(env) {
  await ensure(env.IMPORTS);
  const { results } = await env.IMPORTS.prepare(`SELECT path, error, at FROM announcement_pages
    WHERE state = 'released' ORDER BY at DESC`).bind().all();
  return (results || []).map((r) => ({ path: r.path, by: String(r.error || '').replace(/^handed back by /, ''), at: r.at }));
}

registerConnector('www-announcements', {
  selfSourced: true,
  accepts: [],
  description: 'the three IR lists of www (ad-hoc, voting rights, other regulatory; DE and EN), read in-process; the source cell names www',
  read: async (file, plan, {
    env, fetcher, clock, sleep,
  } = {}) => {
    try {
      return await readAnnouncementLists(fetcher, {
        ...(clock ? { clock } : {}), ...(sleep ? { sleep } : {}),
      });
    } catch (e) {
      // the readiness line says why (the counts stay the last run's): www refused (stopped) or a
      // list page did not answer (error); the monitor keeps the full message
      if (e instanceof ApiError && env?.IMPORTS) {
        // the stored body stays (when the sitemaps were read, the last full reads, order 190)
        const last = await statusBody(env.IMPORTS);
        const why = e.code === 'source-refused' ? { stopped: publicReason(e.message) }
          : { error: publicReason(e.message) };
        const { stopped, error, ...kept } = last || {};
        await saveStatus(env.IMPORTS, new Date().toISOString(), false, { ...kept, ...why });
      }
      throw e;
    }
  },
});
registerTarget('announcement-pages', {
  required: ['url', 'source', 'lang'],
  description: 'IR announcement details copied from www and published under the list item\'s path (limit: the pilot\'s cap per list)',
  write: writeAnnouncements,
});
