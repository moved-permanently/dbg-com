/* The editorial override's way into Document Authoring: "Take out of the feed" sends the editor
   through a short Adobe sign-in, and the callback creates the DA document from the stored copy with
   that fresh token before it releases the page. An existing document is kept, without a stored copy
   nothing is written, and when DA refuses, the page stays in the feed. D1 on node:sqlite, IMS and
   DA are stubs. Texts invented ("Testdaten"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { signSession } from '../tools/workers/dbg-edge/src/gate.js';
import { announcementPage, daDocument } from '../tools/workers/dbg-edge/src/import/announcements.js';

const HOST = 'https://deutsche-boerse.goeslive.today';
const PATH = '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-7';
const DOC = `https://admin.da.live/source/moved-permanently/dbg-com${PATH}.html`;
const ORG = '138A07885EE042D20A495CFA';
const WWW = 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/Testdaten-7';
const page = announcementPage({
  item: { url: WWW },
  html: `<html><h1 class="dbg-page-title">Testdaten 7</h1><div class="topline"><p class="date">Erschienen am: 01.11.2026</p></div>
<div class="detailText"><p>Testdaten AG hat die Stimmrechte <a href="/testdaten.pdf">mitgeteilt</a>.</p>
<table><tr><td>Testdaten</td><td>3,1 %</td></tr></table></div></html>`,
});

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())), sql: db };
}

/** the Worker's env, with the stored copy of the page unless `copy` is false */
function env({ copy = true } = {}) {
  const e = {
    ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live',
    IMPORTS: d1(),
    ADMIN_API_KEY: 'admin-key',
    OVERLAY_TOKEN: 'overlay-token',
    IMPORT_TOKEN: 'import-token',
    IMS_CLIENT_ID: 'dbg-gate-client',
    IMS_CLIENT_SECRET: 'not-a-real-secret',
    GATE_COOKIE_KEY: 'test-cookie-key',
    GATE_ALLOWED_ORGS: `${ORG}@AdobeOrg`,
  };
  if (copy) {
    e.IMPORTS.sql.prepare('INSERT INTO docs (path, feed, title, html, created) VALUES (?, ?, ?, ?, ?)')
      .run(PATH, 'announcement', page.title, page.html, '2026-12-03T05:00:00.000Z');
  }
  return e;
}

/** IMS and DA: `documents` maps a source URL to its text; `da(method)` may answer a request itself */
function world({ documents = {}, da = () => null, orgs = [{ orgRef: { ident: ORG, authSrc: 'AdobeOrg' }, orgName: 'Testdaten' }] } = {}) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = init.method || 'GET';
    const headers = new Headers(init.headers || {});
    calls.push({ url, method, headers });
    if (url.endsWith('/ims/token/v3')) {
      return Response.json({ access_token: 'fresh-user-token', id_token: `x.${btoa(JSON.stringify({ email: 'redaktion@testdaten.example', sub: 's1' }))}.y` });
    }
    if (url.endsWith('/ims/organizations/v5')) return Response.json(orgs);
    if (!url.startsWith('https://admin.da.live/')) return new Response('unexpected', { status: 500 });
    const own = da(method);
    if (own) return own;
    if (method === 'GET') return documents[url] === undefined ? new Response('', { status: 404 }) : new Response(documents[url]);
    if (headers.get('if-none-match') === '*' && documents[url] !== undefined) return new Response('', { status: 412 });
    // eslint-disable-next-line no-param-reassign
    documents[url] = await init.body.get('data').text();
    return new Response('{}', { status: 201 });
  };
  return { calls, documents, da: () => calls.filter((c) => c.url.startsWith('https://admin.da.live/')) };
}

const session = async (e) => `dbg_gate=${await signSession({ user: 'redaktion@testdaten.example', orgs: [`${ORG}@AdobeOrg`], exp: Math.floor(Date.now() / 1000) + 600 }, e.GATE_COOKIE_KEY)}`;
const post = async (e, body, headers) => worker.fetch(new Request(`${HOST}/api/import/announcements`, {
  method: 'POST', headers: { 'content-type': 'application/json', ...(headers || { cookie: await session(e) }) }, body: JSON.stringify(body),
}), e);
const cookieOf = (res, name) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));

/** the click, the sign-in and the callback: { res, result } (result: what the page is told) */
async function takeOut(e, path = PATH) {
  const start = await post(e, { path });
  const { signIn } = await start.json();
  const state = new URL(signIn).searchParams.get('state');
  const res = await worker.fetch(new Request(`${HOST}/_dbg-auth/callback?code=c1&state=${state}`, {
    headers: { cookie: cookieOf(start, 'dbg_gate_state').split(';')[0] },
  }), e);
  const told = cookieOf(res, 'dbg_override');
  return { res, told, result: told && JSON.parse(decodeURIComponent(told.split(';')[0].slice('dbg_override='.length))) };
}
const stateOf = (e) => e.IMPORTS.sql.prepare('SELECT state FROM announcement_pages WHERE path = ?').get(PATH)?.state;
const feedOf = (e) => e.IMPORTS.sql.prepare('SELECT feed FROM docs WHERE path = ?').get(PATH)?.feed;

test('daDocument: the stored copy as a DA document: body, header, main with every block, footer', () => {
  const doc = daDocument(page.html);
  assert.match(doc, /^<body><header><\/header><main>[\s\S]*<\/main><footer><\/footer><\/body>$/);
  ['<h1>Testdaten 7</h1>', '<div class="breadcrumb">', '<div class="topline">', '<div class="table spaced">', '<div class="teaser">',
    '<div class="metadata">', '<a href="https://www.deutsche-boerse.com/testdaten.pdf">mitgeteilt</a>'].forEach((part) => assert.ok(doc.includes(part), part));
  assert.equal(daDocument('<html><body>no main</body></html>'), null);
});

test('the click: nothing is written yet, the answer is the Adobe sign-in with the page signed into the state cookie', async () => {
  const e = env();
  const w = world();
  const res = await post(e, { path: `${HOST}${PATH}` });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.path, PATH);
  const to = new URL(body.signIn);
  assert.equal(to.origin + to.pathname, 'https://ims-na1.adobelogin.com/ims/authorize/v2');
  assert.equal(to.searchParams.get('scope'), 'openid,AdobeID,read_organizations', 'the gate\'s own sign-in, no further scope');
  assert.match(cookieOf(res, 'dbg_gate_state'), /; Path=\/_dbg-auth; .*HttpOnly/);
  assert.equal(to.searchParams.get('puser'), 'redaktion@testdaten.example', 'the signed-in person is known: no email to type');
  assert.equal(w.calls.length, 0);
  assert.equal(feedOf(e), 'announcement');
});

test('an Adobe employee goes straight to the company sign-in: puser adobe.com skips the email page and the account choice', async () => {
  const e = env();
  world();
  const user = await signSession({ user: 'testdaten@adobe.com', orgs: [`${ORG}@AdobeOrg`], exp: Math.floor(Date.now() / 1000) + 600 }, e.GATE_COOKIE_KEY);
  const { signIn } = await (await post(e, { path: PATH }, { cookie: `dbg_gate=${user}` })).json();
  assert.equal(new URL(signIn).searchParams.get('puser'), 'adobe.com');
});

test('the import token cannot take a page out: the document is created in an editor\'s name', async () => {
  const e = env();
  const w = world();
  const res = await post(e, { path: PATH }, { authorization: 'Bearer import-token' });
  assert.equal(res.status, 403);
  assert.match((await res.json()).message, /sign in/i);
  assert.equal(w.calls.length, 0);
  assert.equal(feedOf(e), 'announcement');
});

test('created: the document is written with the user\'s token, only if there is none, read back, and then the page leaves the feed', async () => {
  const e = env();
  const w = world({ da: () => { assert.equal(feedOf(e), 'announcement', 'still in the feed while DA is asked'); return null; } });
  const { res, told, result } = await takeOut(e);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/migration-status/import-center');
  assert.deepEqual([result.path, result.state, result.document, result.by], [PATH, 'released', 'created', 'redaktion@testdaten.example']);
  assert.equal(w.documents[DOC], daDocument(page.html));
  assert.deepEqual(w.da().map((c) => [c.method, c.url]), [['GET', DOC], ['PUT', DOC], ['GET', DOC]]);
  w.da().forEach((c) => assert.equal(c.headers.get('authorization'), 'Bearer fresh-user-token'));
  assert.equal(w.da()[1].headers.get('if-none-match'), '*');
  assert.deepEqual([stateOf(e), feedOf(e)], ['released', 'announcement-released']);
  // nothing previewed or published, and the token is in no cookie
  assert.ok(!w.calls.some((c) => c.url.includes('admin.hlx.page')));
  assert.ok(!res.headers.getSetCookie().join().includes('fresh-user-token'));
  assert.match(told, /; Path=\/migration-status; Max-Age=120; Secure; SameSite=Lax$/);
});

test('kept: a document that is there, or appears while the page is taken out, is never overwritten', async () => {
  const there = env();
  const w = world({ documents: { [DOC]: '<body>Testdaten der Redaktion</body>' } });
  const first = await takeOut(there);
  assert.deepEqual([first.result.state, first.result.document], ['released', 'kept']);
  assert.equal(w.documents[DOC], '<body>Testdaten der Redaktion</body>');
  assert.deepEqual(w.da().map((c) => c.method), ['GET']);
  assert.equal(stateOf(there), 'released');
  // DA's own refusal (412) when somebody creates it between the look and the write
  const late = env();
  world({ da: (method) => (method === 'PUT' ? new Response('', { status: 412 }) : null) });
  const second = await takeOut(late);
  assert.deepEqual([second.result.state, second.result.document], ['released', 'kept']);
});

test('none: without a stored copy nothing is written, the page leaves the feed and the answer says so', async () => {
  const e = env({ copy: false });
  const w = world();
  const { result } = await takeOut(e);
  assert.deepEqual([result.state, result.document, result.copy], ['released', 'none', false]);
  assert.deepEqual(w.da().map((c) => c.method), ['GET']);
});

test('DA refuses or fails: the page stays in the feed, the answer says why', async () => {
  const cases = [
    [() => new Response('', { status: 403 }), /redaktion@testdaten\.example may not write/],
    [() => new Response('', { status: 401 }), /did not accept the sign-in/],
    [(method) => (method === 'PUT' ? new Response('', { status: 500 }) : null), /answered 500/],
    [() => { throw new TypeError('network'); }, /did not answer/],
  ];
  for (const [da, why] of cases) {
    const e = env();
    world({ da });
    // eslint-disable-next-line no-await-in-loop
    const { res, result } = await takeOut(e);
    assert.equal(res.status, 302);
    assert.equal(result.state, 'failed');
    assert.equal(result.path, PATH);
    assert.match(result.message, why);
    // eslint-disable-next-line no-await-in-loop
    const list = await worker.fetch(new Request(`${HOST}/api/import/announcements`, { headers: { cookie: await session(e) } }), e);
    // eslint-disable-next-line no-await-in-loop
    assert.deepEqual([(await list.json()).released, feedOf(e)], [[], 'announcement']);
  }
});

test('a write DA confirms but does not keep counts as failed: the page stays in the feed', async () => {
  const e = env();
  world({ da: (method) => (method === 'PUT' ? new Response('{}', { status: 201 }) : null) });
  const { result } = await takeOut(e);
  assert.equal(result.state, 'failed');
  assert.match(result.message, /not there after/);
  assert.equal(feedOf(e), 'announcement');
});

test('the sign-in ends without access or without a code: nothing is asked of DA, the page stays in the feed', async () => {
  const e = env();
  const w = world({ orgs: [] });
  const { res, told } = await takeOut(e);
  assert.equal(res.status, 403);
  assert.equal(told, undefined);
  assert.match(await res.text(), /The page stays as it was/);
  assert.equal(w.da().length, 0);
  assert.equal(feedOf(e), 'announcement');
});

test('a task cookie signed with another key is not run: a plain sign-in', async () => {
  const e = env();
  const w = world();
  const start = await post(e, { path: PATH });
  const { signIn } = await start.json();
  const state = new URL(signIn).searchParams.get('state');
  const [, target] = cookieOf(start, 'dbg_gate_state').split(';')[0].slice('dbg_gate_state='.length).split('.');
  const forged = await signSession({ task: 'take-out', path: PATH, exp: Math.floor(Date.now() / 1000) + 600 }, 'wrong-key');
  const res = await worker.fetch(new Request(`${HOST}/_dbg-auth/callback?code=c1&state=${state}`, {
    headers: { cookie: `dbg_gate_state=${state}.${target}.${forged}` },
  }), e);
  assert.equal(res.status, 302);
  assert.equal(cookieOf(res, 'dbg_override'), undefined);
  assert.equal(w.da().length, 0);
});

test('reconnect: the page is the feed\'s again, DA is not touched', async () => {
  const e = env();
  const w = world();
  await takeOut(e);
  const before = w.da().length;
  const res = await post(e, { path: PATH, undo: true });
  assert.equal((await res.json()).state, 'copied');
  assert.equal(feedOf(e), 'announcement');
  assert.equal(w.da().length, before);
  assert.equal(w.documents[DOC], daDocument(page.html));
});
