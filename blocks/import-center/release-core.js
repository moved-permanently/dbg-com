/**
 * import-center "Hand back to editors" core, no DOM (order 167b): import plan 9600 copies the IR
 * announcement details from www and its overlay answers for them, ahead of a DA document at the
 * same path. Handing a path back makes the overlay answer 404 there (the plan never copies it
 * again), so the DA document is what the next preview takes. Undo makes the copy the plan's again.
 * API: GET and POST /api/import/announcements (docs/feeds.md). Same-origin, signed in.
 * Unit tests: test/import-center-release.test.mjs.
 */
import { HOST, errorView, callJson } from './import-core.js';
import { frankfurtTime } from './plans-core.js';

export const DA_EDIT = 'https://da.live/edit#/moved-permanently/dbg-com';
const API = '/api/import/announcements';
/** the announcements to choose from: the newest notifications of major holdings */
export const SUGGESTIONS_URL = '/api/news?source=dbg-voting-rights&lang=en&limit=10';
const SUGGESTIONS_MAX = 3;
const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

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
      ? `Handed back: ${r.path}. Now preview the DA document at this path, then publish it. Until then the copy stays on the preview and live site.`
      : `Handed back: ${r.path}. The plan had not copied it yet and never will. Preview and publish the DA document at this path.`;
  }
  if (r.state === 'copied') return `Taken back: the plan copies ${r.path} again from www at its next run (within 15 minutes).`;
  return `Taken back: at its next run the plan copies it, unless the site already has a page there (${r.path}).`;
}

/** rows of the handed-back list: { path, by, at (Frankfurt), da (the DA document) } */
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

/** hand one path back (or take it back with { undo: true }): { ok, result?, error? } */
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

/** the announcements that have a page on the showcase: [{ title, date, path }] */
export function suggestionRows(answer) {
  return (Array.isArray(answer?.items) ? answer.items : [])
    .filter((i) => String(i.showcaseUrl || '').startsWith(`https://${HOST}/`))
    .map((i) => ({
      title: String(i.title || ''),
      date: day.format(new Date(i.date)),
      path: new URL(i.showcaseUrl).pathname,
    }));
}

/** the newest announcements to choose from; [] when the news route does not answer */
export async function loadSuggestions(fetchFn = defaultFetch) {
  const r = await callJson(SUGGESTIONS_URL, { headers: { accept: 'application/json' } }, fetchFn);
  return r.ok ? suggestionRows(r.body).slice(0, SUGGESTIONS_MAX) : [];
}
