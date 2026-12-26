/**
 * import-center "Editorial override" core, no DOM (order 167b): import plan 9600 copies the IR
 * announcement details from www and its overlay answers for them, ahead of a DA document at the
 * same path. An override takes the path out of the feed: the overlay answers 404 there and the plan
 * never copies it again, so the DA document is what the next preview takes. Undo puts it back.
 * API: GET and POST /api/import/announcements (docs/feeds.md). Same-origin, signed in.
 * Unit tests: test/import-center-release.test.mjs.
 */
import { errorView, callJson } from './import-core.js';
import { frankfurtTime } from './plans-core.js';

export const DA_EDIT = 'https://da.live/edit#/moved-permanently/dbg-com';
const API = '/api/import/announcements';

/** { url, init } for POST /api/import/announcements { path, undo } */
export function releaseRequest(path, { undo = false } = {}) {
  return {
    url: API,
    init: {
      method: 'POST',
      credentials: 'include',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ path: String(path || '').trim(), undo: Boolean(undo) }),
    },
  };
}

/** the sentence after an answer: what happened and the editor's next step */
export function releaseOutcome(r) {
  if (r.state === 'released') {
    return r.copy
      ? `Out of the feed: ${r.path}. The feed no longer updates this page. Its last copy stays online until you publish your own version in Document Authoring.`
      : `Out of the feed: ${r.path}. The feed had not copied this page yet and never will. Write and publish it in Document Authoring.`;
  }
  if (r.state === 'copied') return `Back in the feed: ${r.path}. At its next run, within 15 minutes, the feed copies the page from www again and replaces what is online.`;
  return `Back in the feed: ${r.path}. At its next run the feed copies the page, unless the site already has a page of its own there.`;
}

/** rows of the pages out of the feed: { path, by, at (Frankfurt), da (the DA document) } */
export function releasedRows(answer) {
  return (Array.isArray(answer?.released) ? answer.released : []).map((r) => ({
    path: String(r.path || ''),
    by: String(r.by || ''),
    at: frankfurtTime(r.at),
    da: `${DA_EDIT}${r.path}`,
  }));
}

const defaultFetch = (...args) => window.fetch(...args);

/** the API's refusal in its own words; sign-in and network as the imports */
function refusal(status, body) {
  if (status === 401 || status === 0) return errorView(status, body);
  const text = typeof body?.message === 'string' && body.message;
  return text ? { kind: 'other', message: text } : errorView(status, body);
}

/** take one path out of the feed (or put it back with { undo: true }): { ok, result?, error? } */
export async function release(path, { undo = false } = {}, fetchFn = defaultFetch) {
  const req = releaseRequest(path, { undo });
  const r = await callJson(req.url, req.init, fetchFn);
  return r.ok ? { ok: true, result: r.body } : { ok: false, error: refusal(r.status, r.body) };
}

/** GET /api/import/announcements: { rows } or { error } */
export async function loadReleased(fetchFn = defaultFetch) {
  const r = await callJson(API, { credentials: 'include', headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? { rows: releasedRows(r.body) } : { error: refusal(r.status, r.body) };
}
