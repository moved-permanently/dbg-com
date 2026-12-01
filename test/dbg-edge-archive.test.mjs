import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';

// Cloudflare D1 on node:sqlite, as in the import tests.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.all())), sql: db };
}

const LIVE = 'https://main--dbg-com--moved-permanently.aem.live';
const env = (extra = {}) => ({
  ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
  IMPORTS: d1(),
  ...extra,
});

/** The published site: `index` rows (path, lastModified in seconds) and the text of each page. */
function site() {
  const s = { index: [], pages: {}, calls: [] };
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    s.calls.push({ url, init });
    if (url.startsWith(`${LIVE}/query-index.json`)) return Response.json({ data: s.index });
    const path = url.startsWith(LIVE) ? new URL(url).pathname : null;
    if (path && s.pages[path]) {
      return new Response(`<html><head><title>${s.pages[path]}</title></head><body><header></header><main><h1>${s.pages[path]}</h1>`
        + '<picture><source srcset="./media_abc.jpg?width=750"><img src="./media_abc.jpg?width=750" alt=""></picture></main></body></html>', { headers: { 'content-type': 'text/html' } });
    }
    return new Response('nf', { status: 404 });
  };
  return s;
}

const cron = async (e, at = '2026-11-30T20:00:00Z') => {
  const waits = [];
  await worker.scheduled({ scheduledTime: Date.parse(at), cron: '* * * * *' }, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
};
const get = (e, path) => worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`), e);

test('the cron keeps a copy of every published page version; unchanged pages are not fetched again', async () => {
  const e = env();
  const s = site();
  s.index = [
    { path: '/dbg-de', lastModified: '1796050000' },
    { path: '/dbg-de/media', lastModified: '1796050100' },
    { path: '/migration-status', lastModified: '1796050200' },
  ];
  s.pages = { '/dbg-de': 'Start A', '/dbg-de/media': 'Media A', '/migration-status': 'Status' };
  await cron(e);
  const index = s.calls.find((c) => c.url.startsWith(`${LIVE}/query-index.json`));
  assert.equal(index.init.cf.cacheTtlByStatus['200-299'], 0, 'the index is read uncached');
  let versions = await (await get(e, '/api/archive?path=/dbg-de')).json();
  assert.equal(versions.items.length, 1);
  assert.equal((await (await get(e, '/api/archive?path=/migration-status')).json()).items.length, 0, 'gated pages are not archived');
  s.calls.length = 0;
  await cron(e);
  const gets = s.calls.filter((c) => (c.init.method || 'GET') === 'GET');
  assert.equal(gets.filter((c) => !c.url.includes('query-index') && c.url.startsWith(LIVE)).length, 0);
  s.index[0].lastModified = '1796060000';
  s.pages['/dbg-de'] = 'Start B';
  await cron(e);
  versions = await (await get(e, '/api/archive?path=/dbg-de')).json();
  assert.deepEqual(versions.items.map((v) => [v.title, v.validFrom]), [
    ['Start B', new Date(1796060000 * 1000).toISOString()],
    ['Start A', new Date(1796050000 * 1000).toISOString()],
  ], 'newest first');
  assert.equal(typeof versions.items[0].capturedAt, 'string');
  assert.match(versions.items[0].sha, /^[0-9a-f]{64}$/);
});

test('?at= gives the version that was published at that time, with a link to view it', async () => {
  const e = env();
  const s = site();
  s.index = [{ path: '/dbg-de', lastModified: '1796050000' }];
  s.pages = { '/dbg-de': 'Start A' };
  await cron(e);
  s.index[0].lastModified = '1796060000';
  s.pages['/dbg-de'] = 'Start B';
  await cron(e);
  const at = async (iso) => get(e, `/api/archive?path=/dbg-de&at=${iso}`);
  const between = await (await at(new Date(1796055000 * 1000).toISOString())).json();
  assert.equal(between.version.title, 'Start A');
  assert.match(between.version.url, /^https:\/\/deutsche-boerse\.goeslive\.today\/_archive\/\d+\/dbg-de$/);
  assert.equal((await (await at(new Date(1796070000 * 1000).toISOString())).json()).version.title, 'Start B');
  assert.equal((await at(new Date(1796040000 * 1000).toISOString())).status, 404, 'nothing before the first version');
  assert.equal((await at('yesterday')).status, 400);
  assert.equal((await get(e, '/api/archive')).status, 400);
});

test('/_archive/{id}{path} shows the stored page with a notice, never indexed; wrong id or path is 404', async () => {
  const e = env();
  const s = site();
  s.index = [{ path: '/dbg-de/media', lastModified: '1796050000' }];
  s.pages = { '/dbg-de/media': 'Media A' };
  await cron(e);
  const { items: [v] } = await (await get(e, '/api/archive?path=/dbg-de/media')).json();
  const res = await get(e, `/_archive/${v.id}/dbg-de/media`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  const html = await res.text();
  assert.match(html, /<h1>Media A<\/h1>/);
  assert.match(html, /<body><div class="archive-notice"[^>]*>[\s\S]*Archiv[\s\S]*href="\/dbg-de\/media"/);
  assert.match(html, /<img src="\/dbg-de\/media_abc\.jpg\?width=750"/, 'media resolve against the page, not /_archive/');
  assert.match(html, /<source srcset="\/dbg-de\/media_abc\.jpg\?width=750">/);
  assert.equal((await get(e, `/_archive/${v.id}/dbg-de/other`)).status, 404);
  assert.equal((await get(e, '/_archive/999/dbg-de/media')).status, 404);
});

test('a run copies at most ARCHIVE_BATCH new versions; the rest follow on the next runs', async () => {
  const e = env({ ARCHIVE_BATCH: '2' });
  const s = site();
  s.index = ['/a', '/b', '/c'].map((p, i) => ({ path: `/dbg-de${p}`, lastModified: String(1796050000 + i) }));
  s.pages = { '/dbg-de/a': 'A', '/dbg-de/b': 'B', '/dbg-de/c': 'C' };
  await cron(e);
  const count = async () => Promise.all(['a', 'b', 'c'].map(async (p) => (await (await get(e, `/api/archive?path=/dbg-de/${p}`)).json()).items.length));
  assert.deepEqual(await count(), [1, 1, 0], 'oldest first');
  await cron(e);
  assert.deepEqual(await count(), [1, 1, 1]);
});

test('a version is valid from its publish time (admin status), not from its last preview', async () => {
  // the query index carries the time the content was last previewed; a page can be published
  // much later (scheduled publishing), and until then the old version is what visitors saw
  const e = env({ ADMIN_API_KEY: 'admin-key' });
  const s = site();
  const published = { '/dbg-de': 'Mon, 30 Nov 2026 19:27:28 GMT' };
  const fetchSite = globalThis.fetch;
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const m = /^https:\/\/admin\.hlx\.page\/status\/moved-permanently\/dbg-com\/main(\/.*)$/.exec(url);
    if (m) {
      s.calls.push({ url, init });
      if (!published[m[1]]) return new Response('', { status: 503 });
      return Response.json({ live: { status: 200, lastModified: published[m[1]] } });
    }
    return fetchSite(req, init);
  };
  s.index = [{ path: '/dbg-de', lastModified: String(Date.parse('2026-11-30T19:15:36Z') / 1000) }];
  s.pages = { '/dbg-de': 'Start A' };
  await cron(e);
  const status = s.calls.find((c) => c.url.startsWith('https://admin.hlx.page/status/'));
  assert.equal(new Headers(status.init.headers).get('authorization'), 'token admin-key');
  s.index[0].lastModified = String(Date.parse('2026-11-30T19:54:28Z') / 1000);
  s.pages['/dbg-de'] = 'Start B';
  published['/dbg-de'] = 'Mon, 30 Nov 2026 20:10:27 GMT';
  await cron(e);
  const versions = await (await get(e, '/api/archive?path=/dbg-de')).json();
  assert.deepEqual(versions.items.map((v) => [v.title, v.validFrom]), [
    ['Start B', '2026-11-30T20:10:27.000Z'],
    ['Start A', '2026-11-30T19:27:28.000Z'],
  ]);
  const at = async (iso) => (await get(e, `/api/archive?path=/dbg-de&at=${iso}`)).json();
  assert.equal((await at('2026-11-30T20:00:00Z')).version.title, 'Start A', 'previewed, not yet published');
  assert.equal((await at('2026-11-30T20:11:00Z')).version.title, 'Start B');
  const page = await (await get(e, `/_archive/${versions.items[0].id}/dbg-de`)).text();
  assert.match(page, /ab 30\.11\.2026, 21:10 veröffentlicht/, 'the notice names the publish time');
  // no publish time from the admin service: the preview time is the best there is
  s.index.push({ path: '/dbg-de/media', lastModified: String(Date.parse('2026-11-30T18:00:00Z') / 1000) });
  s.pages['/dbg-de/media'] = 'Media A';
  await cron(e);
  const media = await (await get(e, '/api/archive?path=/dbg-de/media')).json();
  assert.equal(media.items[0].validFrom, '2026-11-30T18:00:00.000Z');
});

test('a page edited without a change the query index shows is still copied: live pages are checked in turn', async () => {
  // the query index keeps a row unchanged when only the body of a page changed, so the cron also
  // asks the live pages themselves (HEAD, last-modified), ARCHIVE_PROBE of them per run in turn
  const e = env({ ARCHIVE_PROBE: '2' });
  const s = site();
  const modified = {};
  const fetchSite = globalThis.fetch;
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const path = url.startsWith(LIVE) && !url.includes('query-index') ? new URL(url).pathname : null;
    if (path && (init.method || 'GET') === 'HEAD') {
      s.calls.push({ url, init });
      return new Response(null, { headers: { 'last-modified': new Date(modified[path] * 1000).toUTCString() } });
    }
    const resp = await fetchSite(req, init);
    if (path && modified[path]) {
      const copy = new Response(resp.body, resp);
      copy.headers.set('last-modified', new Date(modified[path] * 1000).toUTCString());
      return copy;
    }
    return resp;
  };
  const pages = ['/dbg-de/a', '/dbg-de/b', '/dbg-de/c'];
  s.index = pages.map((path) => ({ path, lastModified: '1796050000' }));
  pages.forEach((path) => { s.pages[path] = `${path} A`; modified[path] = 1796050000; });
  await cron(e, '2026-11-30T20:00:00Z');
  const count = async (path) => (await (await get(e, `/api/archive?path=${path}`)).json()).items.length;
  assert.deepEqual(await Promise.all(pages.map(count)), [1, 1, 1]);
  s.pages['/dbg-de/c'] = '/dbg-de/c B';
  modified['/dbg-de/c'] = 1796060000; // the index row stays at 1796050000
  s.calls.length = 0;
  await cron(e, '2026-11-30T20:01:00Z');
  await cron(e, '2026-11-30T20:02:00Z');
  const heads = s.calls.filter((c) => (c.init.method || 'GET') === 'HEAD');
  assert.equal(heads.length, 4, 'two pages per run');
  assert.equal(new Set(heads.map((c) => c.url)).size, 3, 'in turn, so every page is asked');
  assert.equal(heads[0].init.headers['cache-control'], 'no-cache');
  const versions = await (await get(e, '/api/archive?path=/dbg-de/c')).json();
  assert.deepEqual(versions.items.map((v) => v.title), ['/dbg-de/c B', '/dbg-de/c A']);
  assert.equal(versions.items[0].validFrom, new Date(1796060000 * 1000).toISOString());
});

test('a newer last-modified with the same HTML is no new version, and the page is not fetched again', async () => {
  // a site-wide change can move every page's last-modified without changing a page
  const e = env({ ARCHIVE_PROBE: '5' });
  const s = site();
  let modified = 1796050000;
  const fetchSite = globalThis.fetch;
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    const live = url.startsWith(LIVE) && !url.includes('query-index');
    if (live && (init.method || 'GET') === 'HEAD') {
      s.calls.push({ url, init });
      return new Response(null, { headers: { 'last-modified': new Date(modified * 1000).toUTCString() } });
    }
    return fetchSite(req, init);
  };
  s.index = [{ path: '/dbg-de/x', lastModified: '1796050000' }];
  s.pages = { '/dbg-de/x': 'X' };
  await cron(e, '2026-11-30T20:00:00Z');
  modified = 1796060000; // the page did not change
  await cron(e, '2026-11-30T20:01:00Z');
  const versions = await (await get(e, '/api/archive?path=/dbg-de/x')).json();
  assert.equal(versions.items.length, 1, 'same HTML, same version');
  s.calls.length = 0;
  await cron(e, '2026-11-30T20:02:00Z');
  const gets = s.calls.filter((c) => (c.init.method || 'GET') === 'GET' && c.url === `${LIVE}/dbg-de/x`);
  assert.equal(gets.length, 0, 'known as seen, not fetched again');
});

/* order 39: one version per publish, and Worker publishes copied at once */
test('pageContent: the page itself (title and main), not the head the code puts around it', async () => {
  const { pageContent } = await import('../tools/workers/dbg-edge/src/archive.js');
  const a = '<html><head><title>T</title><script src="/scripts/a.js"></script></head><body><header></header><main><h1>X</h1></main><footer></footer></body></html>';
  assert.equal(pageContent(a), pageContent(a.replace('/scripts/a.js', '/scripts/b.js?v=2')), 'a code change in the head is no new version');
  assert.notEqual(pageContent(a), pageContent(a.replace('<h1>X', '<h1>Y')));
  assert.notEqual(pageContent(a), pageContent(a.replace('<title>T', '<title>U')));
  assert.equal(pageContent('<p>no main</p>'), '<p>no main</p>', 'without a main the whole text counts');
});

test('distinctVersions: one entry per publish time, the newest copy', async () => {
  const { distinctVersions } = await import('../tools/workers/dbg-edge/src/archive.js');
  const rows = [{ id: 808, valid: 100 }, { id: 695, valid: 100 }, { id: 401, valid: 100 }, { id: 110, valid: 90 }, { id: 108, valid: 80 }];
  assert.deepEqual(distinctVersions(rows).map((r) => r.id), [808, 110, 108]);
  assert.deepEqual(distinctVersions([]), []);
});

test('the versions list shows each publish once, even when the same publish was copied again', async () => {
  const e = env();
  const insert = e.IMPORTS.sql.prepare(`INSERT INTO archive (path, last_modified, published_at, captured_at, title, sha, html)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  insert.run('/dbg-de/x', 100, 1796076240, '2026-11-30T22:07:00Z', 'X', 'a'.repeat(64), '<main>1</main>');
  insert.run('/dbg-de/x', 200, 1796076240, '2026-12-01T00:21:00Z', 'X', 'b'.repeat(64), '<main>1</main>');
  insert.run('/dbg-de/x', 50, 1796070000, '2026-11-30T20:24:00Z', 'X', 'c'.repeat(64), '<main>0</main>');
  const { items } = await (await get(e, '/api/archive?path=/dbg-de/x')).json();
  assert.equal(items.length, 2);
  assert.equal(items[0].capturedAt, '2026-12-01T00:21:00Z', 'the newest copy of that publish');
});

test('a page whose head changed but whose content did not is no new version', async () => {
  const e = env();
  let head = '<script src="/scripts/a.js"></script>';
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.startsWith(`${LIVE}/query-index.json`)) return Response.json({ data: [{ path: '/dbg-de/y', lastModified: head.includes('a.js') ? '1796050000' : '1796060000' }] });
    if (url.startsWith(`${LIVE}/dbg-de/y`)) return new Response(`<html><head><title>Y</title>${head}</head><body><main><h1>Y</h1></main></body></html>`);
    return new Response('nf', { status: 404 });
  };
  await cron(e);
  head = '<script src="/scripts/b.js"></script><meta name="x" content="1">';
  await cron(e, '2026-11-30T20:01:00Z');
  const { items } = await (await get(e, '/api/archive?path=/dbg-de/y')).json();
  assert.equal(items.length, 1);
});

test('a page the Worker publishes from the schedule is copied into the archive at once', async () => {
  const e = env({ ADMIN_API_KEY: 'admin-key' });
  const published = Date.parse('2026-12-09T10:05:02Z');
  // since order 83 a scheduled publish is an approved request for its time (approvals.js)
  e.IMPORTS.sql.exec(`INSERT INTO approvals (id, path, requested_by, requested_at, preview_modified, status, decided_by, decided_at)
    VALUES (1, '/dbg-de/demo/geplante-veroeffentlichung', 'editor@example.com', '2026-12-08T09:00:00Z', NULL, 'scheduled',
      'lead@example.com', '2026-12-08T10:00:00Z');
    INSERT INTO approval_schedule (approval_id, publish_at) VALUES (1, '2026-12-09T10:05:00.000Z');`);
  globalThis.fetch = async (req, init = {}) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url === 'https://main--dbg-com--moved-permanently.aem.page/schedule.json') {
      return Response.json({ data: [] });
    }
    if (url.startsWith('https://admin.hlx.page/live/')) return new Response('{}', { status: 200 });
    if (url.startsWith('https://admin.hlx.page/status/')) return Response.json({ live: { lastModified: new Date(published).toUTCString() } });
    if (url.startsWith(`${LIVE}/query-index.json`)) return Response.json({ data: [] });
    if (url.startsWith(`${LIVE}/dbg-de/demo/geplante-veroeffentlichung`)) {
      return new Response('<html><head><title>Q4</title></head><body><main><h1>Quartalszahlen</h1></main></body></html>', {
        headers: { 'last-modified': new Date(published).toUTCString() },
      });
    }
    if ((init.method || 'GET') === 'HEAD') return new Response(null, { status: 404 });
    return new Response('{"data":[]}', { headers: { 'content-type': 'application/json' } });
  };
  await cron(e, '2026-12-09T10:05:00Z');
  const { items } = await (await get(e, '/api/archive?path=/dbg-de/demo/geplante-veroeffentlichung')).json();
  assert.equal(items.length, 1, 'copied right after the publish, not only when the probe reaches the page');
  assert.equal(items[0].title, 'Q4');
  assert.equal(items[0].validFrom, new Date(Math.floor(published / 1000) * 1000).toISOString());
});
