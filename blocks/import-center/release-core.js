/**
 * import-center "Editorial override" core, no DOM (order 167b): import plan 9600 copies the IR
 * announcement details from www and its overlay answers for them, ahead of a DA document at the
 * same path. An override takes the path out of the feed: the overlay answers 404 there and the plan
 * never copies it again, so the DA document is what the next preview takes. The Worker creates that
 * document from the stored copy first, with the editor's own sign-in: the answer to a take-out is
 * the sign-in address, and the result comes back in a cookie. Undo puts the path back.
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

const DOCUMENT = {
  created: 'The full announcement is now a document in Document Authoring, ready to edit. The page online stays as it is until you publish the document.',
  kept: 'Document Authoring already had a document for this page, and it was kept unchanged. Compare it with the page online before you publish it.',
  none: 'The feed has no stored copy of this page, so the editor starts empty.',
};

/** the sentence after a result: what happened and the editor's next step */
export function releaseOutcome(r) {
  if (r.state === 'failed') return `Still in the feed: ${r.path}. ${r.message}`;
  if (r.state === 'released') return `Out of the feed: ${r.path}. ${DOCUMENT[r.document]}`;
  if (r.state === 'copied') return `Back in the feed: ${r.path}. At its next run, within 15 minutes, the feed copies the page from www again, and its version replaces what is online. The document in Document Authoring is kept.`;
  return `Back in the feed: ${r.path}. At its next run the feed copies the page, unless the site already has a page of its own there. A document in Document Authoring is kept.`;
}

/** taking a page out ends in a sign-in; its callback leaves the result in this cookie, or null */
export const RESULT_COOKIE = 'dbg_override';
export function overrideResult(cookies) {
  const value = String(cookies || '').split('; ').find((c) => c.startsWith(`${RESULT_COOKIE}=`));
  if (!value) return null;
  try {
    return JSON.parse(decodeURIComponent(value.slice(RESULT_COOKIE.length + 1)));
  } catch {
    return null;
  }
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

/**
 * take one path out of the feed (result.signIn: where to go on), or put it back with
 * { undo: true }: { ok, result?, error? }
 */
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
