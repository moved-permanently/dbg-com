/**
 * Taking an announcement out of the feed (the editorial override of order 167b), with its document:
 * the full announcement is put into Document Authoring first, then the page leaves the feed.
 *
 * The document is written with the editor's own Adobe sign-in: POST /api/import/announcements
 * answers with a sign-in address (startTakeOut), the callback of the gate runs takeOutTask with the
 * fresh access token (gate.js), and the token is forgotten. DA checks the editor's write access.
 *
 *   document there       kept as it is, never overwritten (looked up first, and the write itself
 *                        only creates: If-None-Match: *)
 *   no stored copy       nothing is written, the editor starts empty
 *   otherwise            the stored copy (announcements.js daDocument), read back after the write
 *   DA refuses or fails  the page stays in the feed, the result says why
 *
 * Nothing is previewed or published. Tests: test/announcement-take-out.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { signIn } from '../gate.js';
import { outbound } from '../outbound.js';
import { announcementPathOf, daDocument } from './announcements.js';
import { releaseAnnouncement } from './announcement-plan.js';

export const TAKE_OUT = 'take-out';
const PAGE = '/migration-status/import-center';
/** the cookie the import center reads the result from (blocks/import-center/release-core.js) */
const RESULT_COOKIE = 'dbg_override';
const SOURCE = 'https://admin.da.live/source/moved-permanently/dbg-com';

/** the first step, for the signed-in `user`: { body: { path, signIn }, stateCookie } */
export async function startTakeOut(request, env, input, user) {
  const path = announcementPathOf(input);
  if (!path) throw new ApiError(400, 'refused', 'not an IR announcement detail: give its showcase or www address, or its path');
  const to = await signIn(request, env, PAGE, { task: TAKE_OUT, path }, user);
  if (!to) throw new ApiError(503, 'unavailable', 'the sign-in is not set up');
  return { body: { path, signIn: to.location }, stateCookie: to.stateCookie };
}

/** why DA did not take the document, for the editor */
function refusal(status, user) {
  if (status === 401) return 'Document Authoring did not accept the sign-in.';
  if (status === 403) return `${user} may not write documents of this site in Document Authoring.`;
  return `Document Authoring answered ${status}.`;
}

/** the page's document: 'created', 'kept' or 'none' (no stored copy); throws with the reason */
async function ensureDocument(env, path, { user, token }) {
  const ask = async (init = {}) => {
    try {
      return await outbound(`${SOURCE}${path}.html`, {
        ...init,
        headers: { authorization: `Bearer ${token}`, ...init.headers },
        cache: 'no-store',
      });
    } catch (e) {
      throw new ApiError(502, 'da', 'Document Authoring did not answer.');
    }
  };
  const there = await ask();
  if (there.ok) return 'kept';
  if (there.status !== 404) throw new ApiError(502, 'da', refusal(there.status, user));
  const copy = await env.IMPORTS.prepare('SELECT html FROM docs WHERE path = ? AND feed IN (?, ?)')
    .bind(path, 'announcement', 'announcement-released').first();
  const html = copy && daDocument(copy.html);
  if (!html) return 'none';
  const body = new FormData();
  body.append('data', new Blob([html], { type: 'text/html' }));
  const written = await ask({ method: 'PUT', headers: { 'if-none-match': '*' }, body });
  if (written.status === 412) return 'kept';
  if (!written.ok) throw new ApiError(502, 'da', refusal(written.status, user));
  if (!(await ask()).ok) throw new ApiError(502, 'da', 'The document was not there after Document Authoring had taken it.');
  return 'created';
}

/** the task of the gate's callback: { cookie, result }, result.state 'released' or 'failed' */
export async function takeOutTask(env, { path }, who) {
  try {
    const document = await ensureDocument(env, path, who);
    const released = await releaseAnnouncement(env, path, who.user);
    return { cookie: RESULT_COOKIE, result: { ...released, document } };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('take-out', path, e);
    const message = e instanceof ApiError ? e.message : 'The page could not be taken out of the feed. Try again.';
    return { cookie: RESULT_COOKIE, result: { path, state: 'failed', message } };
  }
}
