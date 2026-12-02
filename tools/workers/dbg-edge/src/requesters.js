/**
 * Who asked for a scheduled publish (order 92), from the admin log of dbg-com, the way the change
 * log attributes users (audit.js): the person whose preview of the DA sheet /schedule made the
 * version that first showed the row, and the person whose preview made the page version the
 * request is for. The free-text column "requested by" is never the identity, only a note. When
 * the log cannot name a person (not reachable, no entry, or the Worker's site key made the
 * preview), nobody is named: the request stays pending and cannot be approved (approvals.js).
 * The log is read with the site's log key (LOG_KEY_COM, role author), as the change log does.
 * Unit tests: test/dbg-edge-schedule-requesters.test.mjs.
 */
import { KEY_USERS } from './audit.js';
import { outbound } from './outbound.js';

const LOG = 'https://admin.hlx.page/log/moved-permanently/dbg-com/main';
/** the sheet's path for the status API, and as the log may write it */
export const SHEET_STATUS_PATH = '/schedule.json';
export const SHEET_LOG_PATHS = ['/schedule.json', '/schedule'];
export const NO_REQUESTER = 'Anfrage ohne nachweisbaren Antragsteller';

// a preview is logged when it starts; the version's time (status lastModified) is when it was
// written, a few seconds later. The preview that made a version started at most this long before.
const BEFORE = 2 * 60 * 1000;
const AFTER = 15 * 1000;
const MAX_PAGES = 5;

const time = (v) => new Date(typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v).getTime();

/**
 * The person (lower case) whose successful preview of one of `paths` made the version previewed
 * at `modified`: the last such preview that started in the window before it. null when there is
 * none, or when that preview has no user or was made with a site key (no older one instead).
 */
export function previewerAt(entries, paths, modified, { keyUsers = KEY_USERS } = {}) {
  const t = time(modified);
  if (Number.isNaN(t)) return null;
  const keys = keyUsers.map((u) => u.toLowerCase());
  const [last] = (entries || [])
    .filter((e) => String(e.method || '').toUpperCase() === 'POST' && e.route === 'preview'
      && paths.includes(e.path) && Number(e.status) >= 200 && Number(e.status) < 300)
    .map((e) => ({ e, at: time(e.timestamp) }))
    .filter(({ at }) => at >= t - BEFORE && at <= t + AFTER)
    .sort((a, b) => b.at - a.at);
  const user = String(last?.e.user || '').trim().toLowerCase();
  if (!user || keys.includes(user)) return null;
  return user;
}

/** the log entries around one time (all pages, at most MAX_PAGES); throws when not reachable */
async function logAround(env, modified) {
  if (!env.LOG_KEY_COM) throw new Error('no log key');
  const t = time(modified);
  const from = new Date(t - BEFORE - 60000).toISOString();
  const to = new Date(t + AFTER + 60000).toISOString();
  const read = async (url, page) => {
    const resp = await outbound(url, { headers: { authorization: `token ${env.LOG_KEY_COM}` } });
    if (!resp.ok) throw new Error(`the dbg-com log answered ${resp.status}`);
    const body = await resp.json();
    const next = body.links?.next;
    if (!next || page + 1 >= MAX_PAGES) return body.entries || [];
    return [...(body.entries || []), ...await read(next, page + 1)];
  };
  return read(`${LOG}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, 0);
}

const keyUsersOf = (env) => (env.AUDIT_KEY_USERS
  ? env.AUDIT_KEY_USERS.split(',').map((u) => u.trim()).filter(Boolean)
  : KEY_USERS);

/**
 * { sheetBy, pageBy }: who previewed the sheet version `sheetModified` and the page version
 * `modified` of `path`; null for whoever the log cannot name (also when it is not reachable).
 */
export async function nameRequesters(env, { path, modified, sheetModified }) {
  const keyUsers = keyUsersOf(env);
  const who = async (paths, at) => {
    if (!at) return null;
    try {
      return previewerAt(await logAround(env, at), paths, at, { keyUsers });
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('requesters', e.message);
      return null;
    }
  };
  const [sheetBy, pageBy] = await Promise.all([
    who(SHEET_LOG_PATHS, sheetModified),
    who([path], modified),
  ]);
  return { sheetBy, pageBy };
}
