// The command end to end: twice against a local server that answers the recorded answers (never
// the live API). The first run fetches (200), the second revalidates (304) and writes the same files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import {
  readFileSync, mkdtempSync, existsSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = new URL('..', import.meta.url);
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const RECORDED = ['press-en', 'press-de', 'ir-voting-rights-en', 'ir-voting-rights-de', 'instruments-sap'].map(fixture);

function recordedServer() {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({ url: req.url, ua: req.headers['user-agent'], inm: req.headers['if-none-match'] || null });
    const rec = RECORDED.find((r) => r.path === req.url);
    if (!rec) {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not-found"}');
      return;
    }
    if (req.headers['if-none-match'] === rec.etag) {
      res.writeHead(304, { etag: rec.etag }).end();
      return;
    }
    res.writeHead(200, { etag: rec.etag, 'content-type': 'application/json' }).end(JSON.stringify(rec.body));
  });
  return new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve({ server, seen, base: `http://127.0.0.1:${server.address().port}` })); });
}

test('node digest.mjs twice: 200s, then 304s from the cache file; the CSV and the HTML digest', async () => {
  const { server, seen, base } = await recordedServer();
  const dir = mkdtempSync(join(tmpdir(), 'digest-'));
  try {
    const args = ['digest.mjs', '--base', base, '--out', join(dir, 'out'), '--cache', join(dir, 'cache.json')];
    const first = await run('node', args, { cwd: here });
    assert.match(first.stdout, /200 {2}GET \/api\/news\?source=dbg-press&lang=en&limit=5/);
    assert.match(first.stdout, /200 {2}GET \/api\/news\?source=dbg-voting-rights&lang=en&limit=5/);
    assert.match(first.stdout, /200 {2}GET \/api\/instruments\/search\?q=SAP&limit=5/);
    assert.match(first.stdout, /3 requests: 3 fetched, 0 unchanged \(304\)/);
    const csv = readFileSync(join(dir, 'out', 'digest.csv'), 'utf8');
    const html = readFileSync(join(dir, 'out', 'digest.html'), 'utf8');
    assert.match(csv, /^section,date,title,detail,url,on_showcase\r\n/);
    assert.match(html, /<h1>Deutsche Börse Group: digest<\/h1>/);
    assert.ok(existsSync(join(dir, 'cache.json')));

    const second = await run('node', args, { cwd: here });
    assert.match(second.stdout, /304 {2}GET \/api\/news\?source=dbg-press&lang=en&limit=5 \(unchanged, from the cache\)/);
    assert.match(second.stdout, /3 requests: 0 fetched, 3 unchanged \(304\)/);
    assert.equal(readFileSync(join(dir, 'out', 'digest.csv'), 'utf8'), csv, 'the same data');
    assert.deepEqual(seen.map((s) => Boolean(s.inm)), [false, false, false, true, true, true]);
    assert.ok(seen.every((s) => /^dbg-node-digest\//.test(s.ua)));

    const de = await run('node', [...args, '--lang', 'de', '--no-cache'], { cwd: here });
    assert.match(de.stdout, /200 {2}GET \/api\/news\?source=dbg-press&lang=de&limit=5/);
    assert.match(readFileSync(join(dir, 'out', 'digest.html'), 'utf8'), /<html lang="de">/);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a refused option or a failed request: exit code 1 or 2 with a message, no partial files', async () => {
  const { server, base } = await recordedServer();
  const dir = mkdtempSync(join(tmpdir(), 'digest-'));
  try {
    const bad = await run('node', ['digest.mjs', '--lang', 'fr'], { cwd: here }).then(() => null, (e) => e);
    assert.equal(bad.code, 2);
    assert.match(bad.stderr, /--lang must be de or en/);
    const failed = await run('node', ['digest.mjs', '--base', base, '--q', 'nothing-recorded', '--out', join(dir, 'out'), '--no-cache'], { cwd: here }).then(() => null, (e) => e);
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, /GET \/api\/instruments\/search\?q=nothing-recorded&limit=5: HTTP 404/);
    assert.ok(!existsSync(join(dir, 'out', 'digest.html')), 'nothing written');
    const help = await run('node', ['digest.mjs', '--help'], { cwd: here });
    assert.match(help.stdout, /Usage: node digest\.mjs/);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
