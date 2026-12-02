/**
 * Scheduled publishing for the group site, behind the four-eyes approval (order 83). Authors list
 * pages and times in the DA sheet /schedule (columns "path", "publish at": Frankfurt time
 * "YYYY-MM-DD HH:MM" or ISO with a zone, and optionally "requested by") and preview the sheet.
 * A cron trigger runs every minute and reads the previewed sheet: each row with a future time
 * becomes one approval request for that time (approvals.js), for the page's current preview. Who
 * asked comes from the admin log (order 92, requesters.js): whoever previewed the sheet in the run
 * that first showed the row, and whoever previewed that page version; neither may approve. The
 * "requested by" column is only a note. A second person approves it on
 * /migration-status/freigaben; the cron publishes it at the time only if approved and still the
 * version asked for. Nothing is published without approval. Rows published before order 83 (the
 * schedule table) keep their state. GET /api/import/schedule shows every row with its state.
 */
import { berlinToIso } from './api/eurex.js';
import {
  SHEET_NOTE, completeRequesters, createRequest, ensureSchedule, previewModified, requestFor,
  requesterMissing, runScheduledApprovals,
} from './approvals.js';
import { SHEET_STATUS_PATH, nameRequesters } from './requesters.js';
import { outbound } from './outbound.js';
import { safePagePath } from './paths.js';

export const SCHEDULE_SHEET = 'https://main--dbg-com--moved-permanently.aem.page/schedule.json';

const key = (k) => k.toLowerCase().replace(/[\s_-]/g, '');

function when(value) {
  const v = String(value || '').trim();
  const local = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(v);
  if (local) return berlinToIso(`${local[1]}T${local[2]}:${local[3]}:00`);
  const zoned = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v);
  return zoned ? new Date(v).toISOString() : null;
}

/** Rows of the sheet: { path, at (ISO UTC), error }; rows without path and time are left out. */
export function scheduleRows(sheet) {
  return (sheet?.data || [])
    .map((raw) => Object.fromEntries(Object.entries(raw).map(([k, v]) => [key(k), String(v ?? '').trim()])))
    .filter((row) => row.path || row.publishat)
    .map((row) => {
      const path = row.path || '';
      const at = when(row.publishat);
      let error = null;
      // one normalised page path (order 118): an encoded traversal (%2e%2e) is no page either
      if (!path.startsWith('/') || safePagePath(path) !== path) error = 'the path must start with / and be a page path';
      else if (!at) error = 'the time must be YYYY-MM-DD HH:MM (Frankfurt time)';
      return {
        path, at, error, ...(row.requestedby ? { requestedBy: row.requestedby } : {}),
      };
    });
}

async function readSheet() {
  const resp = await outbound(SCHEDULE_SHEET, {
    headers: { 'cache-control': 'no-cache' },
    cf: { cacheTtlByStatus: { '200-299': 0, '300-599': 0 }, cacheEverything: true },
  });
  if (resp.status === 404) return [];
  if (!resp.ok) throw new Error(`the schedule sheet answered ${resp.status}`);
  return scheduleRows(await resp.json());
}

const published = (s) => s && s.status >= 200 && s.status < 300;

/**
 * the sheet version of the run that first showed a row: stored on first sight (schedule_seen), so
 * a later preview of the sheet by someone else does not change who asked; null while the sheet's
 * preview time cannot be read (the next run tries again)
 */
async function firstSeen(env, row, sheetModified) {
  const seen = () => env.IMPORTS.prepare('SELECT sheet_modified FROM schedule_seen WHERE path = ? AND at = ?')
    .bind(row.path, row.at).first();
  const known = await seen();
  if (known) return known.sheet_modified;
  const modified = await sheetModified();
  if (!modified) return null;
  await env.IMPORTS.prepare(`INSERT OR IGNORE INTO schedule_seen (path, at, sheet_modified, seen_at)
    VALUES (?, ?, ?, ?)`).bind(row.path, row.at, modified, new Date().toISOString()).run();
  return (await seen())?.sheet_modified ?? null;
}

/** One cron run: each new future row becomes a request; approved requests that are due publish. */
export async function runSchedule(env, now = new Date()) {
  if (!env.IMPORTS || !env.ADMIN_API_KEY) return [];
  const rows = (await readSheet()).filter((r) => !r.error && Date.parse(r.at) > now.getTime());
  await ensureSchedule(env);
  const asked = [];
  let sheetTime;
  const sheetModified = () => {
    sheetTime ??= previewModified(env, SHEET_STATUS_PATH).catch(() => null);
    return sheetTime;
  };
  await rows.reduce((prev, row) => prev.then(async () => {
    const existing = await requestFor(env, row.path, row.at);
    if (existing) {
      // the log did not name who asked yet: ask it again (the request cannot be approved before)
      if (existing.status === 'pending' && requesterMissing(existing)) await completeRequesters(env, existing);
      return;
    }
    const seenSheet = await firstSeen(env, row, sheetModified);
    if (!seenSheet) return;
    const modified = await previewModified(env, row.path).catch(() => null);
    if (!modified) return; // not previewed yet: the next run tries again
    const names = await nameRequesters(env, { path: row.path, modified, sheetModified: seenSheet });
    await createRequest(env, {
      path: row.path,
      note: SHEET_NOTE,
      requester: names.sheetBy || '',
      modified,
      publishAt: row.at,
      requesters: {
        sheetModified: seenSheet,
        sheetBy: names.sheetBy,
        pageBy: names.pageBy,
        noted: row.requestedBy || null,
      },
    });
    asked.push(row);
  }), Promise.resolve());
  const publishedNow = await runScheduledApprovals(env, now);
  return { asked, published: publishedNow };
}

const STATE_OF = {
  pending: 'awaiting-approval', scheduled: 'scheduled', approved: 'published', rejected: 'rejected', stale: 'stale', failed: 'failed',
};

/** GET /api/import/schedule: every row of the sheet with the state of its approval. */
export async function scheduleList(env) {
  const rows = await readSheet();
  const { results } = await env.IMPORTS.prepare('SELECT path, at, status, attempts, done_at, ms FROM schedule')
    .bind().all();
  const legacy = new Map(results.map((r) => [`${r.path} ${r.at}`, r]));
  const now = Date.now();
  const items = await Promise.all(rows.map(async (r) => {
    const old = legacy.get(`${r.path} ${r.at}`);
    const req = r.error ? null : await requestFor(env, r.path, r.at);
    let state;
    if (r.error) state = 'invalid';
    else if (req) state = STATE_OF[req.status] || req.status;
    else if (published(old)) state = 'published';
    else if (Date.parse(r.at) <= now) state = 'missed';
    else state = (await previewModified(env, r.path).catch(() => null)) ? 'planned' : 'not-previewed';
    return {
      path: r.path,
      at: r.at,
      state,
      error: r.error,
      requestId: req?.id ?? null,
      requestedBy: req?.requested_by || null,
      pagePreviewedBy: req?.page_by ?? null,
      requesterNote: r.requestedBy ?? null,
      requesterMissing: req ? requesterMissing(req) : false,
      approvedBy: req && ['scheduled', 'approved'].includes(req.status) ? req.decided_by : null,
      status: req?.publish_status ?? old?.status ?? null,
      attempts: req?.attempts ?? old?.attempts ?? 0,
      doneAt: req?.published_at ?? old?.done_at ?? null,
    };
  }));
  return { sheet: SCHEDULE_SHEET, items };
}
