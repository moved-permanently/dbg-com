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
  CIRCULAR_LISTS, circularPage, circularTodo, circularPathOf, circularFilePath, withPdfLinks,
  pdfCounts, MAX_PDF_BYTES, withEurexTheme, circularPicturePath, pictureType, circularPictures,
  withPictureCopies,
} from './circulars.js';
import { brands } from '../origins.js';
import { isPdf } from './pdf.js';
import { publishPage, canPublish } from './publish.js';
import { registerConnector } from './connectors.js';
import { registerTarget } from './plan-targets.js';

export const CIRCULAR_GAP_MS = 2500;
export const CIRCULAR_BUDGET_MS = 150000;
export const CIRCULAR_PER_RUN = 25;
/** the time each list may take to read at the plan's pace (about 5 pages of 50) */
export const CIRCULAR_LIST_BUDGET_MS = 60000;
/**
 * the page's version. 2 (order 203b): the Eurex theme in the metadata (the pilot of 4 Dec ran
 * with 1). 3 (order 207): the in-text pictures kept by the plan, the page pointing to our copies.
 * A copy of an older version whose text is current (from CIRCULAR_TEXT_VERSION) gets what the
 * later versions add from its stored page, published again (only when that changes it), without
 * reading the circular from www again
 */
export const CIRCULAR_VERSION = 3;
/** the oldest version whose text is current: a copy before it is copied again from www */
export const CIRCULAR_TEXT_VERSION = 1;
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
/** order 203b: each attachment PDF's state (copied, failed, large, pending) */
const PDF_TABLE = `CREATE TABLE IF NOT EXISTS circular_files (url TEXT PRIMARY KEY, path TEXT NOT NULL,
  circular TEXT NOT NULL, lang TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  status INTEGER, size INTEGER, at TEXT NOT NULL)`;
/**
 * order 207: each in-text picture's state (copied, failed, large). The preview fetched www's
 * pictures again at every preview and www refused some of those fetches (about:error), so the
 * plan keeps them in files, served on the Eurex host, as the Eurex importer uses its own copies
 */
const PICTURE_TABLE = `CREATE TABLE IF NOT EXISTS circular_pictures (url TEXT PRIMARY KEY, path TEXT NOT NULL,
  state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, status INTEGER, size INTEGER, at TEXT NOT NULL)`;
/** the kept files, as the suspension PDF is kept (suspension-store.js: served by servedFile) */
const FILES_TABLE = `CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, name TEXT NOT NULL, content_type TEXT NOT NULL,
  bytes BLOB NOT NULL, size INTEGER NOT NULL, sha TEXT NOT NULL, date TEXT, at TEXT NOT NULL, source TEXT)`;

async function ensure(db) {
  await db.prepare(TABLE).run();
  await db.prepare(STATUS_TABLE).run();
  await db.prepare(PDF_TABLE).run();
  await db.prepare(PICTURE_TABLE).run();
  await db.prepare(FILES_TABLE).run();
}

async function sha256(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** the attachment PDFs' figures for /api/status (order 203b) */
async function pdfFigures(db) {
  const { results } = await db.prepare('SELECT state, size, tries FROM circular_files').bind().all();
  return pdfCounts(results || [], { maxTries: MAX_TRIES });
}

/** the in-text pictures' figures for /api/status (order 207), counted as the PDFs */
async function pictureFigures(db) {
  const { results } = await db.prepare('SELECT state, size, tries FROM circular_pictures').bind().all();
  return pdfCounts(results || [], { maxTries: MAX_TRIES });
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
    if (r.state === 'copied') return r.version >= CIRCULAR_TEXT_VERSION ? 'copied' : null;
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
  const pace = async () => {
    const gap = CIRCULAR_GAP_MS - (clock() - lastWww);
    if (gap > 0) await sleep(gap);
    lastWww = clock();
  };
  const { results: pdfRows } = await db.prepare('SELECT url, path, circular, lang, state, tries FROM circular_files').bind().all();
  const pdfState = new Map((pdfRows || []).map((r) => [r.url, r]));
  /**
   * one attachment PDF (order 203b): kept as it came in files, at the plan's pace; its state in
   * circular_files; our path when kept, else null (a 403 or 429 stops the run)
   */
  const keepPdf = async (url, circular, lang, date) => {
    const path = circularFilePath(url, lang);
    const before = pdfState.get(url);
    if (before?.state === 'copied') return before.path;
    const given = before?.state === 'large' || (before?.state === 'failed' && before.tries >= MAX_TRIES);
    if (!path || stopped || given) return null;
    await pace();
    const resp = await fetcher(url, { headers: { accept: 'application/pdf', 'user-agent': BROWSER_UA } });
    let state = 'failed';
    let size = null;
    let bytes = null;
    if (refused(resp.status)) {
      stopped = `www.eurex.com answered ${resp.status} for a PDF: stopped, the rest at the plan's next run`;
    } else if (resp.ok) {
      bytes = new Uint8Array(await resp.arrayBuffer());
      size = bytes.length;
      if (!isPdf(bytes)) state = 'failed';
      else state = size > MAX_PDF_BYTES ? 'large' : 'copied';
    }
    if (state === 'copied') {
      await db.prepare(`INSERT INTO files (path, name, content_type, bytes, size, sha, date, at, source)
        VALUES (?, ?, 'application/pdf', ?, ?, ?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET bytes = excluded.bytes,
        size = excluded.size, sha = excluded.sha, date = excluded.date, at = excluded.at, source = excluded.source`)
        .bind(path, path.split('/').pop(), bytes, size, await sha256(bytes), date ?? null, new Date(now).toISOString(), url).run();
    }
    const attempts = (before?.tries || 0) + (state === 'failed' ? 1 : 0);
    await db.prepare(`INSERT INTO circular_files (url, path, circular, lang, state, tries, status, size, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET state = excluded.state,
      tries = excluded.tries, status = excluded.status, size = excluded.size, at = excluded.at`)
      .bind(url, path, circular, lang, state, attempts, resp.status, size, new Date(now)
        .toISOString())
      .run();
    pdfState.set(url, {
      url, path, circular, lang, state, tries: attempts,
    });
    step('pdf', {
      path, www: resp.status, state, size,
    });
    return state === 'copied' ? path : null;
  };
  // order 207: the in-text pictures, kept in files and served on the Eurex host
  const host = brands(env).find((b) => b.brand === 'eurex')?.host || 'eurex.goeslive.today';
  const { results: pictureRows } = await db.prepare('SELECT url, path, state, tries FROM circular_pictures').bind().all();
  const pictureState = new Map((pictureRows || []).map((r) => [r.url, r]));
  /**
   * one picture: { ours } (our URL, kept now or before), { given } (not to be kept: too large, no
   * picture of www's blobs, failed MAX_TRIES times) or { pending } (failed, to be tried again; or
   * the run stopped: a 403 or 429 stops it, and is no failed try)
   */
  const keepPicture = async (url, lang, date) => {
    const path = circularPicturePath(url, lang);
    const before = pictureState.get(url);
    if (before?.state === 'copied') return { ours: `https://${host}${before.path}` };
    if (!path || before?.state === 'large' || (before?.state === 'failed' && before.tries >= MAX_TRIES)) {
      return { given: true };
    }
    if (stopped) return { pending: true };
    await pace();
    const resp = await fetcher(url, { headers: { accept: 'image/*', 'user-agent': BROWSER_UA } });
    if (refused(resp.status)) {
      stopped = `www.eurex.com answered ${resp.status} for a picture: stopped, the rest at the plan's next run`;
      step('picture', { path, www: resp.status, stopped: true });
      return { pending: true };
    }
    let state = 'failed';
    let size = null;
    if (resp.ok) {
      const bytes = new Uint8Array(await resp.arrayBuffer());
      const type = pictureType(bytes);
      size = bytes.length;
      if (type && size > MAX_PDF_BYTES) state = 'large';
      else if (type) {
        state = 'copied';
        await db.prepare(`INSERT INTO files (path, name, content_type, bytes, size, sha, date, at, source)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET content_type = excluded.content_type,
          bytes = excluded.bytes, size = excluded.size, sha = excluded.sha, date = excluded.date, at = excluded.at,
          source = excluded.source`)
          .bind(path, path.split('/').pop(), type, bytes, size, await sha256(bytes), date ?? null, new Date(now).toISOString(), url)
          .run();
      }
    }
    const attempts = (before?.tries || 0) + (state === 'failed' ? 1 : 0);
    await db.prepare(`INSERT INTO circular_pictures (url, path, state, tries, status, size, at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET path = excluded.path, state = excluded.state,
      tries = excluded.tries, status = excluded.status, size = excluded.size, at = excluded.at`)
      .bind(url, path, state, attempts, resp.status, size, new Date(now).toISOString()).run();
    pictureState.set(url, {
      url, path, state, tries: attempts,
    });
    step('picture', {
      path, www: resp.status, state, size,
    });
    if (state === 'copied') return { ours: `https://${host}${path}` };
    return state === 'failed' && attempts < MAX_TRIES ? { pending: true } : { given: true };
  };
  /** a page's pictures: { kept: www URL -> our URL or null (given up), pending } */
  const keepPictures = async (html, lang, date) => {
    const kept = new Map();
    let pending = false;
    const urls = circularPictures(html);
    for (let j = 0; j < urls.length; j += 1) {
      // eslint-disable-next-line no-await-in-loop
      const r = await keepPicture(urls[j], lang, date);
      if (r.pending) pending = true;
      else kept.set(urls[j], r.ours || null);
    }
    return { kept, pending };
  };
  // order 203b, 207: the copies of an older page version get what the later versions add (the
  // theme, the kept pictures) from their stored page first (no circular read again, no new
  // circular), published again where that changes the page; the others only get the version
  let refreshed = 0;
  const { results: older } = await db.prepare(`SELECT c.path, c.lang, c.published, d.title, d.html
    FROM circular_pages c JOIN docs d ON d.path = c.path AND d.feed = 'circular'
    WHERE c.state = 'copied' AND c.version >= ? AND c.version < ? ORDER BY c.path`)
    .bind(CIRCULAR_TEXT_VERSION, CIRCULAR_VERSION).all();
  const asIs = [];
  const inBudget = () => !stopped && clock() - started <= CIRCULAR_BUDGET_MS;
  for (let k = 0; k < (older || []).length && inBudget(); k += 1) {
    /* eslint-disable no-await-in-loop */
    const o = older[k];
    const themed = withEurexTheme(o.html);
    const pics = await keepPictures(themed, o.lang, o.published);
    const html = pics.pending ? null : withPictureCopies(themed, pics.kept);
    if (html === o.html) asIs.push(o.path);
    else if (html) {
      const page = { path: o.path, title: o.title, html };
      const published = await publishPage(env, page, 'circular', () => {}, fetcher);
      if (published.ok) {
        await db.prepare('UPDATE circular_pages SET version = ? WHERE path = ?').bind(CIRCULAR_VERSION, o.path).run();
        refreshed += 1;
      }
      step('refresh', { path: o.path, publish: published.publish ?? null });
    }
    /* eslint-enable no-await-in-loop */
  }
  for (let k = 0; k < asIs.length; k += 100) {
    // eslint-disable-next-line no-await-in-loop
    await db.batch(asIs.slice(k, k + 100).map((p) => db.prepare('UPDATE circular_pages SET version = ? WHERE path = ?')
      .bind(CIRCULAR_VERSION, p)));
  }
  // order 203b: first the PDFs of copied circulars that failed before (tried again like a failed
  // circular); a page with a PDF now kept gets our link and is published again
  const pending = new Map();
  (pdfRows || []).filter((r) => r.state === 'failed' && r.tries < MAX_TRIES)
    .forEach((r) => pending.set(r.circular, [...(pending.get(r.circular) || []), r]));
  const retries = [...pending.entries()];
  const inTime = () => clock() - started <= CIRCULAR_BUDGET_MS;
  for (let k = 0; k < retries.length && !stopped && inTime(); k += 1) {
    const [circular, list] = retries[k];
    /* eslint-disable no-await-in-loop */
    const kept = new Map();
    for (let j = 0; j < list.length; j += 1) {
      const path = await keepPdf(list[j].url, circular, list[j].lang, null);
      if (path) kept.set(list[j].url, path);
    }
    const doc = kept.size ? await db.prepare('SELECT title, html FROM docs WHERE path = ? AND feed = ?')
      .bind(circular, 'circular').first() : null;
    if (doc) {
      const page = { path: circular, title: doc.title, html: withPdfLinks(doc.html, kept) };
      const published = await publishPage(env, page, 'circular', () => {}, fetcher);
      step('pdf-links', { path: circular, pdfs: kept.size, publish: published.publish ?? null });
    }
    /* eslint-enable no-await-in-loop */
  }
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
      await pace();
      const resp = await fetcher(item.url, { headers: { accept: 'text/html', 'user-agent': BROWSER_UA } });
      if (refused(resp.status)) {
        stopped = `www.eurex.com answered ${resp.status}: stopped after ${count.copied + count.failed} circulars this run, the rest at the plan's next run`;
        step('detail', { path: item.path, www: resp.status, stopped: true });
      } else {
        let page = null;
        let error = resp.ok ? null : `www answered ${resp.status}`;
        if (resp.ok) {
          try {
            const html = await resp.text();
            page = circularPage({ item, html, now });
            // order 203b: its attachment PDFs kept first, so the page links our copies
            const kept = new Map();
            for (let j = 0; j < page.pdfs.length; j += 1) {
              const path = await keepPdf(page.pdfs[j], item.path, item.lang, page.published);
              if (path) kept.set(page.pdfs[j], path);
            }
            if (kept.size) {
              page = circularPage({
                item, html, now, files: kept,
              });
            }
            // order 207: its in-text pictures kept, so the page points to our copies; a page
            // with a picture still to copy waits (failed, tried again; not when the run stopped)
            const pics = await keepPictures(page.html, item.lang, page.published);
            if (pics.pending) {
              page = null;
              error = stopped ? null : 'a picture of the circular is not copied yet';
            } else page = { ...page, html: withPictureCopies(page.html, pics.kept) };
          } catch (e) {
            if (!(e instanceof ApiError)) throw e;
            error = e.message;
          }
        }
        const published = page ? await publishPage(env, page, 'circular', () => {}, fetcher) : null;
        if (!page && stopped) {
          // a picture refused: this circular is copied at the plan's next run
          step('detail', { path: item.path, www: resp.status, stopped: true });
        } else if (published?.ok) {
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
    pdfs: await pdfFigures(db),
    pictures: await pictureFigures(db),
    ...(refreshed ? { refreshed } : {}),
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
      // order 203b: the attachment PDFs (total, copied, failed, left, large, bytes)
      ...(b.pdfs ? { pdfs: b.pdfs } : {}),
      // order 207: the in-text pictures (the same figures)
      ...(b.pictures ? { pictures: b.pictures } : {}),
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
