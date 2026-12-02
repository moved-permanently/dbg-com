/* order 103: content export from Document Authoring (read only) and the restore dry run */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  typeOf, exportSite, restorePlan, metadataWww,
} from '../tools/export/da.mjs';

const ORG = 'org';
const SITE = 'site';
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** a fake Document Authoring: list (2 entries a page, continuation token) and source; counts calls */
function fakeDa(files, { failOnce = null } = {}) {
  const calls = [];
  let failed = false;
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers || {});
    calls.push({ url: u.pathname, auth: headers.get('authorization'), token: headers.get('da-continuation-token') });
    if (failOnce && u.pathname.endsWith(failOnce) && !failed) {
      failed = true;
      return new Response('slow down', { status: 429, headers: { 'retry-after': '0' } });
    }
    const [, kind, org, site, ...rest] = u.pathname.split('/');
    const path = `/${rest.join('/')}`.replace(/\/$/, '') || '';
    if (org !== ORG || site !== SITE) return new Response('', { status: 404 });
    if (kind === 'list') {
      const prefix = path === '/' ? '' : path;
      const names = new Map();
      Object.keys(files).filter((p) => p.startsWith(`${prefix}/`)).forEach((p) => {
        const rel = p.slice(prefix.length + 1);
        const [first, ...more] = rel.split('/');
        if (more.length) names.set(first, { path: `/${ORG}/${SITE}${prefix}/${first}`, name: first });
        else {
          const dot = first.lastIndexOf('.');
          names.set(first, {
            path: `/${ORG}/${SITE}${p}`, name: first.slice(0, dot), ext: first.slice(dot + 1), lastModified: files[p].lastModified,
          });
        }
      });
      const all = [...names.values()];
      const start = Number(headers.get('da-continuation-token') || 0);
      const page = all.slice(start, start + 2);
      const next = start + 2 < all.length ? String(start + 2) : null;
      return Response.json(page, { headers: next ? { 'da-continuation-token': next } : {} });
    }
    if (kind === 'source') {
      const f = files[path];
      return f ? new Response(f.body, { headers: { 'content-type': f.type || 'application/octet-stream' } }) : new Response('', { status: 404 });
    }
    return new Response('', { status: 400 });
  };
  return { fetchFn, calls };
}

const FILES = () => ({
  '/index.html': { body: '<body><main><div><h1>Home</h1></div></main></body>', lastModified: 1000, type: 'text/html' },
  '/nav.html': { body: '<body><main><ul><li>x</li></ul></main></body>', lastModified: 1001, type: 'text/html' },
  '/redirects.json': { body: '{"total":0,"data":[]}', lastModified: 1002, type: 'application/json' },
  '/ex-en/markets.html': { body: '<body><main><p>m</p></main></body>', lastModified: 1003, type: 'text/html' },
  '/ex-en/.markets/photo.png': { body: Buffer.from([137, 80, 78, 71, 1, 2, 3]), lastModified: 1004, type: 'image/png' },
  '/media/static/logo.svg': { body: '<svg/>', lastModified: 1005, type: 'image/svg+xml' },
});

test('typeOf: documents, sheets and media by extension', () => {
  assert.equal(typeOf('html'), 'document');
  assert.equal(typeOf('json'), 'sheet');
  ['png', 'jpg', 'svg', 'mp4', 'pdf'].forEach((e) => assert.equal(typeOf(e), 'media'));
});

test('exportSite: every document, sheet and media file under its DA path, with a manifest; the token is sent, never logged', async () => {
  const out = mkdtempSync(join(tmpdir(), 'export-'));
  const { fetchFn, calls } = fakeDa(FILES(), { failOnce: '/ex-en/markets.html' });
  const logs = [];
  const result = await exportSite({
    org: ORG, site: SITE, out, fetchFn, token: 'secret-ims-token', log: (l) => logs.push(l), spacingMs: 0, retryBaseMs: 1,
  });
  assert.deepEqual([result.counts.document, result.counts.sheet, result.counts.media, result.folders], [3, 1, 2, 4]);
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
  assert.deepEqual([manifest.org, manifest.site], [ORG, SITE]);
  const entry = manifest.files.find((f) => f.path === '/ex-en/.markets/photo.png');
  assert.deepEqual(entry, {
    path: '/ex-en/.markets/photo.png', type: 'media', size: 7, lastModified: 1004, sha256: sha(Buffer.from([137, 80, 78, 71, 1, 2, 3])),
  });
  assert.equal(readFileSync(join(out, 'ex-en/markets.html'), 'utf8'), '<body><main><p>m</p></main></body>', 'HTML as DA stores it');
  assert.ok(existsSync(join(out, 'redirects.json')));
  assert.ok(calls.every((c) => c.auth === 'Bearer secret-ims-token'));
  assert.ok(calls.some((c) => c.token), 'follows the continuation token of long folders');
  assert.equal(calls.filter((c) => c.url.endsWith('/ex-en/markets.html')).length, 2, 'retried after the 429');
  assert.doesNotMatch(logs.join('\n'), /secret-ims-token/);
  rmSync(out, { recursive: true });
});

test('exportSite resumes: unchanged files are not fetched again, changed and missing ones are', async () => {
  const out = mkdtempSync(join(tmpdir(), 'export-'));
  const files = FILES();
  await exportSite({
    org: ORG, site: SITE, out, fetchFn: fakeDa(files).fetchFn, log: () => {}, spacingMs: 0,
  });
  files['/nav.html'] = { ...files['/nav.html'], body: '<body><main><ul><li>new</li></ul></main></body>', lastModified: 2001 };
  rmSync(join(out, 'media/static/logo.svg'));
  writeFileSync(join(out, 'index.html'), 'tampered');
  const second = fakeDa(files);
  const result = await exportSite({
    org: ORG, site: SITE, out, fetchFn: second.fetchFn, log: () => {}, spacingMs: 0,
  });
  const sources = second.calls.filter((c) => c.url.startsWith('/source/')).map((c) => c.url).sort();
  assert.deepEqual(sources, ['/source/org/site/index.html', '/source/org/site/media/static/logo.svg', '/source/org/site/nav.html']);
  assert.equal(result.skipped, 3);
  assert.equal(readFileSync(join(out, 'nav.html'), 'utf8'), '<body><main><ul><li>new</li></ul></main></body>');
  rmSync(out, { recursive: true });
});

test('restorePlan: what a restore would upload where (dry run only), and files that no longer match the manifest', () => {
  const manifest = {
    org: ORG, site: SITE, files: [{ path: '/index.html', type: 'document', size: 3, sha256: sha('abc') }, { path: '/x.png', type: 'media', size: 1, sha256: 'nope' }],
  };
  const read = (p) => (p === '/index.html' ? Buffer.from('abc') : Buffer.from('z'));
  const plan = restorePlan(manifest, { org: 'org2', site: 'site2', read });
  assert.deepEqual(plan.uploads.map((u) => [u.method, u.url, u.size]), [
    ['POST', 'https://admin.da.live/source/org2/site2/index.html', 3],
    ['POST', 'https://admin.da.live/source/org2/site2/x.png', 1],
  ]);
  assert.deepEqual(plan.mismatches, ['/x.png']);
});

test('metadataWww: www images or media in a DA document\'s metadata block', () => {
  const doc = (rows) => `<body><main><div><p><a href="https://www.deutsche-boerse.com/x.jpg">photo</a></p></div><div><div class="metadata">${rows.map(([k, v]) => `<div><div>${k}</div><div>${v}</div></div>`).join('')}</div></div></main></body>`;
  assert.deepEqual(metadataWww(doc([['Title', 'T'], ['Image', '<img src="https://content.da.live/o/s/a.jpg">']])), []);
  assert.deepEqual(metadataWww(doc([['Image', '<picture><img src="https://www.eurex.com/a.jpg"></picture>'], ['og:image', 'https://www.deutsche-boerse.com/b.png'], ['Video', 'https://www.eurex.com/v.mp4'], ['Description', 'see https://www.eurex.com/page']])), [
    { key: 'Image', value: 'https://www.eurex.com/a.jpg' },
    { key: 'og:image', value: 'https://www.deutsche-boerse.com/b.png' },
    { key: 'Video', value: 'https://www.eurex.com/v.mp4' },
  ]);
  assert.deepEqual(metadataWww('<body><main><p>no metadata</p></main></body>'), []);
  assert.deepEqual(metadataWww(doc([['Image', '<img src="https://deutsche-boerse.com/c.jpg">']])), [{ key: 'Image', value: 'https://deutsche-boerse.com/c.jpg' }], 'also without www');
});

test('restore.mjs refuses a real run without --prefix (order 129: a restore writes only under a prefix)', async () => {
  const run = promisify(execFile);
  const err = await run('node', ['tools/export/restore.mjs', '/nonexistent-folder', 'org/site']).then(() => null, (e) => e);
  assert.equal(err.code, 2);
  assert.match(err.stderr, /--prefix/);
});
