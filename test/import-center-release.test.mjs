/* order 167b: the import monitor's "Editorial override" panel, its core without DOM: the request,
   the outcome text that tells the editor the next step, the list of pages out of the feed with their
   DA document, and the API's refusals in its own words. Invented paths. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  releaseRequest, releaseOutcome, releasedRows, release, overrideResult, DA_EDIT,
} from '../blocks/import-center/release-core.js';

const PATH = '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen/testdaten-ag-1';

test('releaseRequest: POST /api/import/announcements with the path (trimmed) and undo, signed in', () => {
  const r = releaseRequest(`  ${PATH} `);
  assert.equal(r.url, '/api/import/announcements');
  assert.equal(r.init.method, 'POST');
  assert.equal(r.init.credentials, 'include');
  assert.deepEqual(JSON.parse(r.init.body), { path: PATH, undo: false });
  assert.deepEqual(JSON.parse(releaseRequest(PATH, { undo: true }).init.body), { path: PATH, undo: true });
});

test('releaseOutcome: what the override did with the document, what stays online, and what reconnecting does', () => {
  const out = { path: PATH, state: 'released', copy: true };
  assert.equal(releaseOutcome({ ...out, document: 'created' }), `Out of the feed: ${PATH}. The full announcement is now a document in Document Authoring, ready to edit. The page online stays as it is until you publish the document.`);
  assert.equal(releaseOutcome({ ...out, document: 'kept' }), `Out of the feed: ${PATH}. Document Authoring already had a document for this page, and it was kept unchanged. Compare it with the page online before you publish it.`);
  assert.equal(releaseOutcome({ ...out, copy: false, document: 'none' }), `Out of the feed: ${PATH}. The feed has no stored copy of this page, so the editor starts empty.`);
  assert.equal(releaseOutcome({ path: PATH, state: 'failed', message: 'Document Authoring answered 500.' }), `Still in the feed: ${PATH}. Document Authoring answered 500.`);
  assert.equal(releaseOutcome({ path: PATH, state: 'copied', copy: true }), `Back in the feed: ${PATH}. At its next run, within 15 minutes, the feed copies the page from www again, and its version replaces what is online. The document in Document Authoring is kept.`);
  assert.equal(releaseOutcome({ path: PATH, state: 'new', copy: false }), `Back in the feed: ${PATH}. At its next run the feed copies the page, unless the site already has a page of its own there. A document in Document Authoring is kept.`);
});

test('overrideResult: the result the sign-in callback leaves in the cookie dbg_override, null without one or when it is not readable', () => {
  const result = { path: PATH, state: 'released', document: 'created' };
  assert.deepEqual(overrideResult(`a=1; dbg_override=${encodeURIComponent(JSON.stringify(result))}; b=2`), result);
  assert.equal(overrideResult('a=1'), null);
  assert.equal(overrideResult('dbg_override=%7Bbroken'), null);
});

test('releasedRows: path, who, when (Frankfurt), the DA document to preview', () => {
  const rows = releasedRows({ released: [{ path: PATH, by: 'Testdaten Redaktion', at: '2026-12-03T06:10:00.000Z' }] });
  assert.deepEqual(rows, [{
    path: PATH, by: 'Testdaten Redaktion', at: '3 Dec, 07:10', da: `${DA_EDIT}${PATH}`,
  }]);
  assert.equal(DA_EDIT, 'https://da.live/edit#/moved-permanently/dbg-com');
  assert.deepEqual(releasedRows(null), []);
});

test('release: the sign-in to go to, or the API\'s refusal in its own words (400 not an announcement, 409 not out of the feed), sign-in on 401', async () => {
  const answer = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const ok = await release(PATH, {}, answer(200, { path: PATH, signIn: 'https://ims.example/authorize' }));
  assert.equal(ok.ok, true);
  assert.equal(ok.result.signIn, 'https://ims.example/authorize');
  const bad = await release('/dbg-de/media/x', {}, answer(400, { error: 'refused', message: 'not an IR announcement detail: give its showcase or www address, or its path' }));
  assert.deepEqual([bad.ok, bad.error.message], [false, 'not an IR announcement detail: give its showcase or www address, or its path']);
  const conflict = await release(PATH, { undo: true }, answer(409, { error: 'conflict', message: `${PATH} is not out of the feed` }));
  assert.match(conflict.error.message, /is not out of the feed/);
  const signin = await release(PATH, {}, answer(401, { error: 'unauthorized' }));
  assert.equal(signin.error.kind, 'signin');
});
