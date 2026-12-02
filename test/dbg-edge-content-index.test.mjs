/* order 135: a trailing slash names the folder's index page in /api/content and GraphQL page(path:), as the page head does (order 134) */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { contentPagePath } from '../tools/workers/dbg-edge/src/paths.js';
import { resetLanguageMap } from '../tools/workers/dbg-edge/src/alternates.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { SCHEMA_SDL } from '../tools/workers/dbg-edge/src/api/graphql-sdl.js';

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const G = 'https://deutsche-boerse.goeslive.today';
const ROWS = [
  { de: '/dbg-de/maerkte-services/ims', en: '/dbg-en/markets-services/ims' },
  { de: '/dbg-de/maerkte-services/ims/', en: '/dbg-en/markets-services/ims/' },
];
const PAGES = {
  '/dbg-de/maerkte-services/ims': 'Investment Management Solutions',
  '/dbg-de/maerkte-services/ims/': 'Index',
  '/dbg-en/markets-services/ims': 'Investment Management Solutions',
  '/dbg-en/markets-services/ims/': 'Index',
  '/dbg-de/ueber-uns': 'Über uns',
};
const html = (title) => `<html><head><title>${title}</title><meta name="description" content="${title} page"></head><body><main><div><h1>${title}</h1></div></main></body></html>`;

function origins() {
  const asked = [];
  globalThis.fetch = async (req) => {
    const url = new URL(typeof req === 'string' ? req : req.url);
    if (url.pathname === '/language-map.json') return Response.json({ data: ROWS });
    if (url.pathname === '/query-index.json') {
      return Response.json({ data: url.hostname.includes('dbg-com') ? Object.entries(PAGES).map(([path, title]) => ({ path, title, lastModified: '1764600000' })) : [] });
    }
    if (url.pathname.endsWith('.json')) return Response.json({ data: [] });
    asked.push(url.pathname);
    return PAGES[url.pathname]
      ? new Response(html(PAGES[url.pathname]), { headers: { 'content-type': 'text/html; charset=utf-8' } })
      : new Response('not found', { status: 404 });
  };
  return asked;
}
const ctx = { waitUntil: () => {} };
const get = (path) => worker.fetch(new Request(`${G}${path}`), { ORIGINS }, ctx);
const gql = async (query) => (await worker.fetch(new Request(`${G}/api/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) }), { ORIGINS }, ctx)).json();

test('contentPagePath: safePagePath, keeping one trailing slash (the folder\'s index page)', () => {
  assert.equal(contentPagePath('/dbg-de/maerkte-services/ims/'), '/dbg-de/maerkte-services/ims/');
  assert.equal(contentPagePath('dbg-de/maerkte-services/ims/'), '/dbg-de/maerkte-services/ims/');
  assert.equal(contentPagePath('/dbg-de/maerkte-services/ims'), '/dbg-de/maerkte-services/ims');
  assert.equal(contentPagePath('/dbg-de%2Fmaerkte-services%2Fims%2F'), '/dbg-de/maerkte-services/ims/', 'an encoded slash too');
  assert.equal(contentPagePath('/'), '/');
  assert.equal(contentPagePath('//'), null);
  ['/dbg-de/../x/', '/dbg-de/%2e%2e/x/', '/dbg-de/x/?a', '', null, '/dbg-de/x//'].forEach((p) => assert.equal(contentPagePath(p), null, String(p)));
});

test('GET /api/content: with a trailing slash the index page, without one its sibling; each with its own alternates', async () => {
  resetLanguageMap();
  const asked = origins();
  const index = await get('/api/content/dbg-de/maerkte-services/ims/');
  assert.equal(index.status, 200);
  const a = await index.json();
  assert.deepEqual([a.path, a.url, a.metadata.title], ['/dbg-de/maerkte-services/ims/', `${G}/dbg-de/maerkte-services/ims/`, 'Index']);
  assert.deepEqual(a.alternates.map((x) => x.path), ['/dbg-de/maerkte-services/ims/', '/dbg-en/markets-services/ims/']);
  const page = await (await get('/api/content/dbg-de/maerkte-services/ims')).json();
  assert.deepEqual([page.path, page.metadata.title], ['/dbg-de/maerkte-services/ims', 'Investment Management Solutions']);
  assert.deepEqual(page.alternates.map((x) => x.path), ['/dbg-de/maerkte-services/ims', '/dbg-en/markets-services/ims']);
  const encoded = await (await get('/api/content/dbg-en%2Fmarkets-services%2Fims%2F')).json();
  assert.deepEqual([encoded.path, encoded.metadata.title], ['/dbg-en/markets-services/ims/', 'Index']);
  assert.deepEqual(asked, ['/dbg-de/maerkte-services/ims/', '/dbg-de/maerkte-services/ims', '/dbg-en/markets-services/ims/'], 'each asks the origin for the page it names');
});

test('a trailing slash where the folder has no index page is 404, not the sibling', async () => {
  resetLanguageMap();
  origins();
  const res = await get('/api/content/dbg-de/ueber-uns/');
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'not-found');
  assert.equal((await get('/api/content/dbg-de/ueber-uns')).status, 200);
  assert.equal((await get('/api/content/dbg-de/nope/')).status, 404);
});

test('GraphQL page(path:): the index page with a trailing slash, the sibling without; content and alternates follow', async () => {
  resetLanguageMap();
  origins();
  const q = (path) => `{ page(path: "${path}") { path title content { title } alternates { path } } }`;
  const index = await gql(q('/dbg-de/maerkte-services/ims/'));
  assert.equal(index.errors, undefined, JSON.stringify(index.errors));
  assert.deepEqual(index.data.page, {
    path: '/dbg-de/maerkte-services/ims/', title: 'Index', content: { title: 'Index' }, alternates: [{ path: '/dbg-de/maerkte-services/ims/' }, { path: '/dbg-en/markets-services/ims/' }],
  });
  const page = await gql(q('/dbg-de/maerkte-services/ims'));
  assert.deepEqual(page.data.page, {
    path: '/dbg-de/maerkte-services/ims', title: 'Investment Management Solutions', content: { title: 'Investment Management Solutions' }, alternates: [{ path: '/dbg-de/maerkte-services/ims' }, { path: '/dbg-en/markets-services/ims' }],
  });
  assert.equal((await gql(q('/dbg-de/ueber-uns/'))).data.page, null, 'no index page there: null, not the sibling');
});

test('a page the index does not list, asked with a trailing slash, answers from its content (the index page) or null', async () => {
  resetLanguageMap();
  origins();
  PAGES['/dbg-de/demo/'] = 'Demo index';
  const r = await gql('{ page(path: "/dbg-de/demo/") { path title } }');
  assert.deepEqual(r.data.page, { path: '/dbg-de/demo/', title: 'Demo index' });
  delete PAGES['/dbg-de/demo/'];
});

test('OpenAPI and the schema say it', () => {
  assert.match(OPENAPI.paths['/api/content/{path}'].get.description, /trailing slash/);
  assert.match(SCHEMA_SDL, /page\(path: String!\): Page|trailing slash/);
  assert.match(SCHEMA_SDL, /trailing slash/);
});
