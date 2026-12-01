/**
 * Scheduled publishing for the group site. Authors list pages and times in the DA sheet
 * /schedule (columns "path" and "publish at": Frankfurt time "YYYY-MM-DD HH:MM", or ISO with a
 * zone) and preview the sheet. A cron trigger runs every minute, reads the previewed sheet and
 * publishes every due page once through the admin API with the site key; publishing takes the
 * page as last previewed. A failed publish is tried again on the next runs, five times at most.
 * State per row (path and time) in D1 IMPORTS, table schedule; GET /api/import/schedule shows it.
 */
import { archiveNow } from './archive.js';
import { berlinToIso } from './api/eurex.js';

export const SCHEDULE_SHEET = 'https://main--dbg-com--moved-permanently.aem.page/schedule.json';
const LIVE = 'https://admin.hlx.page/live/moved-permanently/dbg-com/main';
const MAX_ATTEMPTS = 5;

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
      return { path, at, error };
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

/** One cron run: publish what is due and not published yet. */
export async function runSchedule(env, now = new Date()) {
  if (!env.IMPORTS || !env.ADMIN_API_KEY) return [];
  const due = (await readSheet()).filter((r) => !r.error && Date.parse(r.at) <= now.getTime());
  const done = [];
  await due.reduce((prev, row) => prev.then(async () => {
    const state = await env.IMPORTS.prepare('SELECT status, attempts FROM schedule WHERE path = ? AND at = ?')
      .bind(row.path, row.at).first();
    if (published(state) || (state && state.attempts >= MAX_ATTEMPTS)) return;
    const started = Date.now();
    const resp = await fetch(`${LIVE}${row.path}`, {
      method: 'POST',
      headers: { authorization: `token ${env.ADMIN_API_KEY}` },
    });
    const ms = Date.now() - started;
    await env.IMPORTS.prepare(`INSERT INTO schedule (path, at, status, attempts, done_at, ms)
      VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT(path, at) DO UPDATE SET status = excluded.status,
      attempts = attempts + 1, done_at = excluded.done_at, ms = excluded.ms`)
      .bind(row.path, row.at, resp.status, new Date().toISOString(), ms).run();
    if (resp.ok) await archiveNow(env, row.path);
    done.push({ ...row, status: resp.status });
  }), Promise.resolve());
  return done;
}

/** GET /api/import/schedule: every row of the sheet with its state. */
export async function scheduleList(env) {
  const rows = await readSheet();
  const { results } = await env.IMPORTS.prepare('SELECT path, at, status, attempts, done_at, ms FROM schedule')
    .bind().all();
  const states = new Map(results.map((r) => [`${r.path} ${r.at}`, r]));
  const now = Date.now();
  const items = rows.map((r) => {
    const s = states.get(`${r.path} ${r.at}`);
    let state = 'planned';
    if (r.error) state = 'invalid';
    else if (published(s)) state = 'published';
    else if (s && s.attempts >= MAX_ATTEMPTS) state = 'failed';
    else if (s) state = 'retrying';
    else if (Date.parse(r.at) <= now) state = 'due';
    return {
      path: r.path,
      at: r.at,
      state,
      error: r.error,
      status: s?.status ?? null,
      attempts: s?.attempts ?? 0,
      doneAt: s?.done_at ?? null,
      ms: s?.ms ?? null,
    };
  });
  return { sheet: SCHEDULE_SHEET, items };
}
