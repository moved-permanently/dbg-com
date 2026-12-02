/* order 129: a real restore of an export into a prefix (the restore drill), DA only */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { restorePrefix, restoreTarget, restoreSite } from '../tools/export/da.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const PREFIX = '/drafts/restore-drill/2026-12-02';

test('restorePrefix: a target under /drafts/, plain segments only; anything else refused', () => {
  assert.equal(restorePrefix('/drafts/restore-drill/2026-12-02'), PREFIX);
  assert.equal(restorePrefix('/drafts/restore-drill/2026-12-02/'), PREFIX, 'no trailing slash');
  ['', '/', '/ex-en', '/drafts', '/drafts/', '/drafts/../ex-en', '/drafts/a//b', '/drafts/a b', 'drafts/x', '/drafts/%2e%2e/x', null]
    .forEach((p) => assert.throws(() => restorePrefix(p), /prefix/, String(p)));
});

test('restoreTarget: the file\'s path under the prefix; a path that would leave it refused', () => {
  assert.equal(restoreTarget(PREFIX, '/ex-en/markets.html'), `${PREFIX}/ex-en/markets.html`);
  assert.equal(restoreTarget(PREFIX, '/ex-en/.markets/photo.png'), `${PREFIX}/ex-en/.markets/photo.png`, 'a document\'s image folder');
  ['/../x.html', '/ex-en/../../x.html', 'ex-en/x.html', '/a//b.html', ''].forEach((p) => assert.throws(() => restoreTarget(PREFIX, p), /outside|path/, p));
});

/** an export folder with a manifest */
function exportFolder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'restore-'));
  const entries = Object.entries(files).map(([path, body]) => {
    const buf = Buffer.from(body);
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), buf);
    const ext = path.split('.').pop();
    return {
      path, type: { html: 'document', json: 'sheet' }[ext] || 'media', size: buf.length, lastModified: 1, sha256: sha(buf),
    };
  });
  const counts = { document: 0, sheet: 0, media: 0 };
  entries.forEach((e) => { counts[e.type] += 1; });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
    org: 'org', site: 'site', counts, files: entries, errors: [],
  }));
  return dir;
}

/** a fake DA that stores POSTed files (multipart `data`) and answers them on GET; `alter` changes one on the way */
function fakeDa({ alter = null } = {}) {
  const stored = new Map();
  const calls = [];
  let inFlight = 0;
  let most = 0;
  const fetchFn = async (url, init = {}) => {
    inFlight += 1;
    most = Math.max(most, inFlight);
    await new Promise((r) => { setTimeout(r, 2); });
    try {
      const u = new URL(url);
      const method = init.method || 'GET';
      calls.push({ method, path: u.pathname, at: Date.now() });
      const path = u.pathname.replace(/^\/source\/org\/site/, '');
      if (method === 'POST') {
        const data = init.body.get('data');
        let buf = Buffer.from(await data.arrayBuffer());
        if (alter && path.endsWith(alter)) buf = Buffer.concat([buf, Buffer.from(' ')]);
        stored.set(path, buf);
        return new Response('{}', { status: 201 });
      }
      return stored.has(path) ? new Response(stored.get(path)) : new Response('', { status: 404 });
    } finally {
      inFlight -= 1;
    }
  };
  return {
    fetchFn, calls, stored, most: () => most,
  };
}

const FILES = {
  '/ex-en/markets.html': '<body><main><p>m</p></main></body>',
  '/index.html': '<body><main><h1>Home</h1></main></body>',
  '/redirects.json': '{"total":0,"data":[]}',
  '/ex-en/.markets/photo.png': '\x89PNG\x01\x02',
  '/media/logo.svg': '<svg/>',
};

test('restoreSite: media, then sheets, then documents, each POSTed under the prefix and read back against its sha256', async () => {
  const dir = exportFolder(FILES);
  const da = fakeDa();
  const r = await restoreSite({
    folder: dir, org: 'org', site: 'site', prefix: PREFIX, fetchFn: da.fetchFn, log: () => {}, spacingMs: 5,
  });
  assert.deepEqual([r.uploaded, r.verified, r.skipped, r.failed.length], [5, 5, 0, 0]);
  assert.equal(r.requests, 10, 'one POST and one read-back per file');
  const posts = da.calls.filter((c) => c.method === 'POST').map((c) => c.path.replace(`/source/org/site${PREFIX}`, ''));
  assert.deepEqual(posts.map((p) => p.split('.').pop()), ['png', 'svg', 'json', 'html', 'html'], 'media, sheets, documents');
  assert.ok(da.calls.every((c) => c.path.startsWith(`/source/org/site${PREFIX}/`)), 'nothing outside the prefix');
  assert.ok(da.most() <= 3, 'at most 3 at a time');
  assert.equal(da.stored.get(`${PREFIX}/ex-en/markets.html`).toString(), FILES['/ex-en/markets.html']);
  assert.deepEqual(r.counts, { document: 2, sheet: 1, media: 2 });
});

test('restoreSite resumes: a second run uploads nothing that was verified; a file DA changed is reported, not counted', async () => {
  const dir = exportFolder(FILES);
  const da = fakeDa({ alter: 'markets.html' });
  const first = await restoreSite({
    folder: dir, org: 'org', site: 'site', prefix: PREFIX, fetchFn: da.fetchFn, log: () => {}, spacingMs: 1,
  });
  assert.deepEqual(first.failed.map((f) => [f.path, f.reason]), [['/ex-en/markets.html', 'read back with another sha256']]);
  assert.ok(existsSync(join(dir, '.restore-state.jsonl')));
  const again = fakeDa();
  again.stored.clear();
  const second = await restoreSite({
    folder: dir, org: 'org', site: 'site', prefix: PREFIX, fetchFn: again.fetchFn, log: () => {}, spacingMs: 1,
  });
  assert.deepEqual([second.skipped, second.uploaded], [4, 1], 'only the failed one again');
  assert.deepEqual(again.calls.filter((c) => c.method === 'POST').map((c) => c.path), [`/source/org/site${PREFIX}/ex-en/markets.html`]);
});

test('restoreSite refuses an export whose files no longer match the manifest, before writing anything', async () => {
  const dir = exportFolder(FILES);
  writeFileSync(join(dir, '/index.html'), 'changed');
  const da = fakeDa();
  await assert.rejects(restoreSite({
    folder: dir, org: 'org', site: 'site', prefix: PREFIX, fetchFn: da.fetchFn, log: () => {},
  }), /1 files? no longer match(es)? the manifest: \/index\.html/);
  assert.equal(da.calls.length, 0);
  assert.ok(!readFileSync(join(dir, 'manifest.json'), 'utf8').includes('restore'), 'the manifest is left as it is');
});

test('restore.mjs: a real run needs --prefix (and refuses one outside /drafts/); --dry-run as before', async () => {
  const run = promisify(execFile);
  const dir = exportFolder(FILES);
  const none = await run('node', ['tools/export/restore.mjs', dir, 'org/site']).then(() => null, (e) => e);
  assert.equal(none.code, 2);
  assert.match(none.stderr, /--prefix/);
  const outside = await run('node', ['tools/export/restore.mjs', dir, 'org/site', '--prefix', '/ex-en']).then(() => null, (e) => e);
  assert.equal(outside.code, 2);
  assert.match(outside.stderr, /prefix/);
  const dry = await run('node', ['tools/export/restore.mjs', dir, 'org/site', '--dry-run', '--prefix', PREFIX]);
  assert.match(dry.stdout, new RegExp(`POST https://admin.da.live/source/org/site${PREFIX}/ex-en/markets.html`));
  assert.match(dry.stdout, /Nothing was uploaded/);
});
