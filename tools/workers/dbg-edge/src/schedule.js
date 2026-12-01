/**
 * Scheduled publishing for the group site, behind the four-eyes approval (order 83). Authors list
 * pages and times in the DA sheet /schedule (columns "path", "publish at": Frankfurt time
 * "YYYY-MM-DD HH:MM" or ISO with a zone, and optionally "requested by") and preview the sheet.
 * A cron trigger runs every minute and reads the previewed sheet: each row with a future time
 * becomes one approval request for that time (approvals.js; requester: the "requested by" column,
 * else "Zeitplan-Sheet"), for the page's current preview. A second person approves it on
 * /migration-status/freigaben; the cron publishes it at the time only if approved and still the
 * version asked for. Nothing is published without approval. Rows published before order 83 (the
 * schedule table) keep their state. GET /api/import/schedule shows every row with its state.
 */
import { berlinToIso } from './api/eurex.js';
import {
  createRequest, previewModified, requestFor, runScheduledApprovals,
} from './approvals.js';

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
      if (!path.startsWith('/') || path.includes('..')) error = 'the path must start with /';
      else if (!at) error = 'the time must be YYYY-MM-DD HH:MM (Frankfurt time)';
      return {
        path, at, error, ...(row.requestedby ? { requestedBy: row.requestedby } : {}),
      };
    });
}

async function readSheet() {
  const resp = await fetch(SCHEDULE_SHEET, {
    headers: { 'cache-control': 'no-cache' },
    cf: { cacheTtlByStatus: { '200-299': 0, '300-599': 0 }, cacheEverything: true },
  });
  if (resp.status === 404) return [];
  if (!resp.ok) throw new Error(`the schedule sheet answered ${resp.status}`);
  return scheduleRows(await resp.json());
}

const published = (s) => s && s.status >= 200 && s.status < 300;
const SHEET_REQUESTER = 'Zeitplan-Sheet';

/** One cron run: each new future row becomes a request; approved requests that are due publish. */
export async function runSchedule(env, now = new Date()) {
  if (!env.IMPORTS || !env.ADMIN_API_KEY) return [];
  const rows = (await readSheet()).filter((r) => !r.error && Date.parse(r.at) > now.getTime());
  const asked = [];
  await rows.reduce((prev, row) => prev.then(async () => {
    if (await requestFor(env, row.path, row.at)) return;
    const modified = await previewModified(env, row.path).catch(() => null);
    if (!modified) return; // not previewed yet: the next run tries again
    await createRequest(env, {
      path: row.path,
      note: 'Zeitplan /schedule',
      requester: row.requestedBy || SHEET_REQUESTER,
      modified,
      publishAt: row.at,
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
      requestedBy: req?.requested_by ?? r.requestedBy ?? null,
      approvedBy: req && ['scheduled', 'approved'].includes(req.status) ? req.decided_by : null,
      status: req?.publish_status ?? old?.status ?? null,
      attempts: req?.attempts ?? old?.attempts ?? 0,
      doneAt: req?.published_at ?? old?.done_at ?? null,
    };
  }));
  return { sheet: SCHEDULE_SHEET, items };
}
